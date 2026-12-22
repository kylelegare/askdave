import { DurableObject } from "cloudflare:workers";
import { DAY, HOUR } from "../core/config.ts";
import { isClosedEntry } from "../core/hours.ts";
import type { Env } from "../env.ts";
import type { Answer, AskInput, Preview } from "../mcp/server.ts";
import { SlackClient } from "../slack/client.ts";
import { handleEvent, handleInteraction, toMember, type Interaction, type SlackEvent } from "../slack/inbound.ts";
import { pump } from "../slack/pump.ts";
import { Company, Refused, type CheckRequest, type ConfirmedBy } from "./company.ts";
import type { Db, Value } from "./db.ts";

class ObjectDb implements Db {
  private readonly storage: DurableObjectStorage;
  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
  }
  all<T>(sql: string, ...args: Value[]): T[] {
    return this.storage.sql.exec(sql, ...args).toArray() as T[];
  }
  run(sql: string, ...args: Value[]): void {
    this.storage.sql.exec(sql, ...args);
  }
  tx<T>(fn: () => T): T {
    return this.storage.transactionSync(fn);
  }
}

/** Who's calling, straight from their token. */
export interface Caller {
  personId: string;
  signedInAt: number;
}

export type ToolCall =
  | { tool: "check"; input: CheckRequest }
  | { tool: "findPeople"; input: Parameters<Company["findPeople"]>[1] }
  | { tool: "preview"; input: AskInput }
  | { tool: "ask"; input: AskInput; confirmedBy: ConfirmedBy }
  | { tool: "checkReply"; questionId: string | undefined }
  | { tool: "cancel"; questionId: string };

export interface OperatorSettings {
  topics?: { person: string; topic: string; keywords?: string[]; role: "knows" | "decides" }[];
  strictTopics?: { name: string; keywords?: string[] }[];
  fallback?: string;
  /** Days nobody is messaged: "12-25", "2026-12-24" or "2026-12-24 to 2027-01-01". */
  closed?: string[];
  installedBy?: string;
}

/** One per company, with its own database. All the rules live in Company. */
export class CompanyObject extends DurableObject<Env> {
  private readonly company: Company;
  private readonly slack: SlackClient;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.company = new Company(new ObjectDb(ctx.storage));
    this.slack = new SlackClient(env.SLACK_BOT_TOKEN);
  }

  /** Set the alarm for whatever's due next. Slack is only ever called from the alarm. */
  private async wake(): Promise<void> {
    const at = this.company.nextWake();
    if (at === undefined) return this.ctx.storage.deleteAlarm();
    await this.ctx.storage.setAlarm(Math.max(at, Date.now()));
  }

  override async alarm(): Promise<void> {
    if (this.company.status === "active" && Date.now() - this.company.lastSync > DAY) await this.sync().catch(() => this.trouble("people sync failed"));
    this.company.tick();
    await pump(this.company, { connect: `${this.env.PUBLIC_URL}/connect` }, (call) => this.slack.send(call.method, call.body));
    await this.wake();
  }

  // ---------------------------------------------------------------- tools

  async tool(caller: Caller, call: ToolCall): Promise<Answer> {
    if (!this.company.signedIn(caller.personId, caller.signedInAt)) return { ok: false, problem: "You're signed out of Ask Dave. Reconnect it in your AI app's settings." };
    const me = caller.personId;
    if (call.tool === "check" || call.tool === "findPeople") await this.refreshDnd();
    try {
      switch (call.tool) {
        case "check":
          return { ok: true, value: this.company.check(me, call.input) };
        case "findPeople":
          return { ok: true, value: this.company.findPeople(me, call.input) };
        case "preview": {
          const p = this.company.prepareAsk(me, call.input);
          const preview: Preview = { name: p.person.name, title: p.person.title, message: p.message, when: p.when, sources: p.sources.map(({ title, says, url }) => ({ title, says, url })), alreadySent: p.existing !== undefined };
          return { ok: true, value: preview };
        }
        case "ask":
          return { ok: true, value: this.company.askPerson(me, call.input, call.confirmedBy) };
        case "checkReply":
          return { ok: true, value: this.company.checkReply(me, call.questionId) };
        case "cancel":
          return { ok: true, value: this.company.cancel(me, call.questionId) };
      }
    } catch (error) {
      if (error instanceof Refused) return { ok: false, problem: error.message };
      this.trouble(`${call.tool} failed: ${error instanceof Error ? error.name : "unknown"}`);
      return { ok: false, problem: "Something went wrong on our side, and nothing was sent. Try again in a minute." };
    } finally {
      await this.wake();
    }
  }

  private dndAt = 0;

  /** Best effort. A slow Slack shouldn't slow down an answer. */
  private async refreshDnd(): Promise<void> {
    const now = Date.now();
    if (now - this.dndAt < HOUR / 6 || this.company.status !== "active") return;
    this.dndAt = now;
    const ids = this.company.askable().slice(0, 50);
    if (ids.length === 0) return;
    const slow = new Promise<undefined>((resolve) => setTimeout(resolve, 1500));
    const until = await Promise.race([this.slack.dnd(ids, now).catch(() => undefined), slow]);
    if (until) this.company.setDnd(until);
  }

  /** Asked whenever a token is refreshed, so a dead login is thrown away and not just refused. */
  async stillSignedIn(caller: Caller): Promise<boolean> {
    return this.company.signedIn(caller.personId, caller.signedInAt) !== undefined;
  }

  async everyone(): Promise<string[]> {
    return this.company.everyone();
  }

  /** Called at sign-in. Guests, bots and strangers don't get a token. */
  async maySignIn(personId: string): Promise<"yes" | "not_installed" | "not_allowed"> {
    const { status } = this.company;
    if (status === "new" || status === "removed") return "not_installed";
    if (!this.company.person(personId)) await this.sync().catch(() => this.trouble("people sync failed"));
    return this.company.mayBeAsked(personId) ? "yes" : "not_allowed";
  }

  // ---------------------------------------------------------------- slack

  async slackEvent(eventId: string, event: SlackEvent): Promise<void> {
    handleEvent(this.company, eventId, event);
    await this.wake();
  }

  /** Returns an InteractionResult as JSON, because modals nest too deeply for RPC's types. */
  async slackInteraction(payload: Interaction): Promise<string> {
    const result = handleInteraction(this.company, payload);
    await this.wake();
    return JSON.stringify(result);
  }

  private async sync(): Promise<void> {
    const teamId = this.company.company?.teamId;
    if (!teamId) return;
    const asked = Date.now();
    const users = await this.slack.users();
    // We may have been wiped while Slack was answering.
    if (this.company.company?.teamId !== teamId || this.company.status === "removed") return;
    this.company.saveMembers(users.map((u) => toMember(u, teamId)), asked);
  }

  // ------------------------------------------------------------- operator

  async operator(action: string, settings: OperatorSettings): Promise<{ ok: boolean; [key: string]: unknown }> {
    try {
      return await this.operate(action, settings);
    } finally {
      await this.wake();
    }
  }

  private async operate(action: string, settings: OperatorSettings): Promise<{ ok: boolean; [key: string]: unknown }> {
    const company = this.company;
    switch (action) {
      case "setup": {
        const team = await this.slack.team().catch((e: Error) => e.message);
        if (typeof team === "string") return { ok: false, problem: team };
        if (team.teamId !== this.env.SLACK_TEAM_ID) return { ok: false, problem: "SLACK_BOT_TOKEN belongs to a different workspace than SLACK_TEAM_ID." };
        if (team.enterprise) return { ok: false, problem: "This workspace is part of a Slack Enterprise organization, which Ask Dave doesn't support." };
        const asked = Date.now();
        const users = await this.slack.users().catch((e: Error) => e.message);
        if (typeof users === "string") return { ok: false, problem: users };
        // Work out the whole file before changing anything.
        const members = users.map((u) => toMember(u, team.teamId));
        const problems: string[] = [];
        const find = (who: string): string => {
          const hits = members.filter((m) => m.canBeAsked && (m.id === who || m.name.toLowerCase() === who.trim().toLowerCase()));
          if (hits.length !== 1) problems.push(`${hits.length === 0 ? "Nobody" : "More than one person"} who can be asked is called “${who}”. Use their Slack ID.`);
          return hits[0]?.id ?? "";
        };
        const listings = (settings.topics ?? []).map((t) => ({ slackId: find(t.person), topic: t.topic, keywords: t.keywords ?? [], role: t.role }));
        const fallback = settings.fallback ? find(settings.fallback) : "";
        const installedBy = settings.installedBy ? find(settings.installedBy) : undefined;
        for (const day of settings.closed ?? []) if (!isClosedEntry(day)) problems.push(`I can't read the closed date “${day}”. Use 12-25 for every year, 2026-12-24 for one day, or 2026-12-24 to 2027-01-01.`);
        if (problems.length > 0) return { ok: false, problem: problems.join(" ") };
        company.install(team.teamId, team.name);
        company.saveMembers(members, asked);
        company.configure({ listings, fallback, ...(settings.closed ? { closed: settings.closed } : {}), ...(settings.strictTopics ? { strictTopics: settings.strictTopics.map((t) => ({ name: t.name, keywords: t.keywords ?? [] })) } : {}) });
        if (installedBy) company.install(team.teamId, team.name, installedBy);
        return { ok: true, ...company.totals() };
      }
      case "status":
        return { ok: true, ...company.totals() };
      case "off":
      case "on":
        company.setOff(action === "off");
        return { ok: true, status: company.status };
      case "delete-everything":
        company.wipe();
        await this.ctx.storage.deleteAlarm();
        return { ok: true, status: company.status };
      default:
        return { ok: false, problem: "Use setup, status, off, on or delete-everything." };
    }
  }

  /** For Cloudflare's logs. Say what broke, never what anyone said. */
  private trouble(what: string): void {
    console.error(`askdave: ${what}`);
  }
}
