import { MINUTE } from "../core/config.ts";
import { handleEvent, handleInteraction, type InteractionResult, type SlackEvent } from "../slack/inbound.ts";
import { pump } from "../slack/pump.ts";
import type { Json, SlackCall } from "../slack/render.ts";
import { Company, type CheckRequest, type SendResult } from "../store/company.ts";
import { LISTINGS, NOW, PEOPLE, SOURCES, STRICT_TOPICS, TEAM, TZ } from "./fixtures/company.ts";
import type { TestQuestion } from "./fixtures/questions.ts";
import { NodeDb } from "./sqlite.ts";

export interface Dm {
  to: string;
  channel: string;
  ts: string;
  threadTs: string | undefined;
  blocks: Json[];
  /** Everything a person would read, one block per line. */
  text: string;
  at: number;
}

export function readable(value: Json): string {
  if (Array.isArray(value)) return value.map(readable).filter(Boolean).join("\n");
  if (value && typeof value === "object") {
    if (value["type"] === "rich_text_section" || value["type"] === "rich_text_quote") return (value["elements"] as Json[]).map(readable).join("");
    if (value["type"] === "user") return `@${value["user_id"]}`;
    if (value["type"] === "actions") return (value["elements"] as Json[]).map((e) => `[${readable((e as { text: Json }).text)}]`).join(" ");
    if (typeof value["text"] === "string") return value["text"];
    return [value["text"], value["elements"], value["blocks"], value["label"]].filter((v) => v !== undefined).map((v) => readable(v!)).filter(Boolean).join("\n");
  }
  return "";
}

/** A pretend Slack, a pretend clock and one company. Everything else is the real code. */
export class World {
  now = NOW;
  readonly db = new NodeDb();
  readonly company: Company;
  readonly dms: Dm[] = [];
  readonly homes = new Map<string, string>();
  /** Set to make Slack misbehave for the next calls. */
  faults: SendResult[] = [];
  /** Called when someone gets a new question. */
  onQuestion: ((person: string, dm: Dm) => void) | undefined;
  private serial = 0;

  private readonly team: string;

  constructor(team = TEAM) {
    this.team = team;
    this.company = new Company(this.db, () => this.now, () => `${this.team.toLowerCase()}${String(++this.serial).padStart(5, "0")}`);
    this.company.install(team, "Pretty Good Ladders");
    this.company.saveMembers(PEOPLE.map((p) => ({ id: p.slackId, name: p.name, title: p.title, tz: TZ, canBeAsked: true, gone: false })));
    this.company.configure({ listings: [...LISTINGS], strictTopics: STRICT_TOPICS, fallback: "U0LINDA" });
  }

  send = async (call: SlackCall): Promise<SendResult> => {
    const fault = this.faults.shift();
    if (fault) return fault;
    const b = call.body;
    if (call.method === "views.publish") {
      this.homes.set(b["user_id"] as string, readable(b["view"]!));
      return { ok: true };
    }
    if (call.method === "chat.update") {
      const dm = this.dms.find((d) => d.ts === b["ts"] && d.channel === b["channel"]);
      if (!dm) return { ok: false, retry: false, error: "message_not_found" };
      dm.blocks = b["blocks"] as Json[];
      dm.text = readable(dm.blocks);
      return { ok: true };
    }
    const target = b["channel"] as string;
    const to = target.startsWith("D") ? `U${target.slice(1)}` : target;
    const dm: Dm = { to, channel: `D${to.slice(1)}`, ts: `${this.now / 1000}.${String(this.dms.length).padStart(6, "0")}`, threadTs: b["thread_ts"] as string | undefined, blocks: b["blocks"] as Json[], text: readable(b["blocks"]!), at: this.now };
    this.dms.push(dm);
    if (dm.text.includes("[Reply]")) this.onQuestion?.(to, dm);
    return { ok: true, channel: dm.channel, ts: dm.ts };
  };

  async settle(): Promise<void> {
    this.company.tick();
    await pump(this.company, { connect: "https://askdave.example/connect" }, this.send);
  }

  /** Move the clock, stopping wherever the product asked to be woken. */
  async pass(ms: number): Promise<void> {
    const end = this.now + ms;
    await this.settle();
    for (let i = 0; i < 5000; i++) {
      const wake = this.company.nextWake();
      if (wake === undefined || wake > end) break;
      this.now = Math.max(wake, this.now + 1);
      await this.settle();
    }
    this.now = end;
    await this.settle();
  }

  event(event: SlackEvent, id = `Ev${++this.serial}`): void {
    handleEvent(this.company, id, event);
  }

  /** Someone types in their DM with the bot. */
  types(person: string, text: string, under?: Dm, id?: string): string {
    const ts = `${this.now / 1000}.9${String(++this.serial).padStart(5, "0")}`;
    this.event({ type: "message", channel: `D${person.slice(1)}`, channel_type: "im", user: person, text, ts, ...(under ? { thread_ts: under.ts } : {}) }, id);
    return ts;
  }

  clicks(person: string, dm: Dm, label: string): InteractionResult {
    for (const block of dm.blocks as { type: string; elements?: { text?: { text: string }; action_id: string; value: string }[] }[]) {
      const hit = block.type === "actions" && block.elements?.find((e) => e.text?.text === label);
      if (hit) return handleInteraction(this.company, { type: "block_actions", user: { id: person }, container: { type: "message" }, actions: [{ action_id: hit.action_id, value: hit.value }] });
    }
    throw new Error(`No “${label}” button in: ${dm.text}`);
  }

  submits(person: string, opened: InteractionResult, values: Record<string, object>): InteractionResult {
    const view = opened.open as { callback_id: string; private_metadata: string };
    return handleInteraction(this.company, {
      type: "view_submission",
      user: { id: person },
      view: { callback_id: view.callback_id, private_metadata: view.private_metadata, state: { values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { v }])) } },
    });
  }

  dmsTo(person: string): Dm[] {
    return this.dms.filter((d) => d.to === person);
  }

  lastTo(person: string): Dm {
    const dm = this.dmsTo(person).at(-1);
    if (!dm) throw new Error(`${person} has no messages`);
    return dm;
  }

  questionsTo(person: string): Dm[] {
    return this.dmsTo(person).filter((d) => d.text.includes("Sent by") || d.text.includes("Answered."));
  }

  /** Ask, with the yes already given. */
  ask(asker: string, q: TestQuestion, pick?: string) {
    const check = this.company.check(asker, request(q));
    const person = pick ? check.people.find((p) => p.person_id === pick) : check.people[0];
    if (!check.check_id || !person) throw new Error("Nobody to ask");
    return { check, person, result: this.company.askPerson(asker, { check_id: check.check_id, person_id: person.person_id, person_name: person.name, message: check.suggested_message! }, "app") as { question_id: string; status: string; tell_user: string } };
  }
}

export function request(q: TestQuestion): CheckRequest {
  return {
    question: q.question, topic: q.topic, keywords: q.keywords, likely_roles: q.roles, goes_to_customer: q.customer ?? false,
    asks_for_secret: q.secret ?? false, sources_disagree: q.disagree ?? false, sources: q.sources.map((id) => SOURCES[id]),
  };
}

export const minutes = (n: number) => n * MINUTE;
