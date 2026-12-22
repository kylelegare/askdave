import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { readable } from "../sim/world.ts";
import { QUESTIONS } from "../sim/fixtures/questions.ts";
import { request } from "../sim/world.ts";
import { consentPage } from "../auth/pages.ts";
import { Live, URL_BASE, type SlackRequest } from "./live.ts";

/** One run of the real Worker, start to finish. Tests share it and go in order. */
let live: Live;
let kyle = "";
const party = request(QUESTIONS[0]!);
const text = (body: Record<string, unknown>) => readable(body["blocks"] as never);
const TOPICS = { topics: [{ person: "Dave Kowalski", topic: "security", role: "decides" }], fallback: "Linda Okafor" };

beforeAll(async () => {
  live = await Live.start();
}, 60_000);
afterAll(() => live?.mf.dispose());

describe("before setup", () => {
  test("nobody can sign in", async () => {
    expect((await live.signIn("U0KYLE")).location).toBe(`${URL_BASE}/not-installed`);
  });
  test("the operator route needs its key", async () => {
    expect((await live.operator("status", {}, "wrong")).status).toBe(404);
    expect((await live.fetch("/operator")).status).toBe(404);
  });
  test("a typo in the topics file changes nothing", async () => {
    const got = (await (await live.operator("setup", { topics: [{ person: "Dave Kowalsky", topic: "x", role: "knows" }] })).json()) as object;
    expect(got).toMatchObject({ ok: false, problem: expect.stringContaining("Dave Kowalsky") });
    expect(await (await live.operator("status")).json()).toMatchObject({ status: "new" });
  });
  test("setup", async () => {
    expect(await (await live.operator("setup", TOPICS)).json()).toMatchObject({ ok: true, status: "active", people: 10, listings: 1 });
  });
});

describe("signing in", () => {
  test("an AI app can find its way from a 401", async () => {
    const no = await live.fetch("/mcp", { method: "POST", body: "{}" });
    expect(no.status).toBe(401);
    const where = /resource_metadata="([^"]+)"/.exec(no.headers.get("www-authenticate") ?? "")![1]!;
    const resource = (await (await live.fetch(new URL(where).pathname)).json()) as object;
    expect(resource).toMatchObject({ resource: `${URL_BASE}/mcp`, authorization_servers: [URL_BASE] });
    const server = (await (await live.fetch("/.well-known/oauth-authorization-server")).json()) as { token_endpoint_auth_methods_supported: string[] };
    expect(server).toMatchObject({ client_id_metadata_document_supported: true, code_challenge_methods_supported: ["S256"] });
    expect(server.token_endpoint_auth_methods_supported).toContain("none");
  });
  test("Kyle signs in", async () => {
    const got = await live.signIn("U0KYLE");
    expect(got.body).toContain("Claude &#60;b&#62;");
    expect(got.body).toContain("claude.ai");
    expect(got.token).toBeTruthy();
    expect(got.refresh).toBeTruthy();
    kyle = got.token!;
  });
  test("a different browser, a forged identity, another company and a guest don't", async () => {
    expect((await live.signIn("U0KYLE", { dropCookies: true })).token).toBeUndefined();
    for (const claims of [{ nonce: "other" }, { aud: "someone-else" }, { iss: "https://evil.example" }, { exp: 1 }]) {
      expect(await live.signIn("U0KYLE", { claims })).toMatchObject({ status: 400, location: "" });
    }
    expect((await live.signIn("U0KYLE", { team: "T0OTHER" })).location).toContain("not-installed");
    live.members.push({ id: "U0GUEST", team_id: "T0LADDERS", is_restricted: true, profile: { real_name: "Guest" } });
    expect(await live.signIn("U0GUEST")).toMatchObject({ status: 403 });
  });
});

describe("the party scene, for real", () => {
  let client: Client;
  let forms: { message: string }[] = [];
  let answer: object = { action: "accept", content: { send: true } };
  let check: any;

  test("a current app connects and sees five tools", async () => {
    client = new Client({ name: "test", version: "1" }, { capabilities: { elicitation: { form: {} } }, versionNegotiation: { mode: "auto" } } as never);
    client.setRequestHandler("elicitation/create", (r: any) => {
      forms.push(r.params);
      return answer as never;
    });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${URL_BASE}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${kyle}` } },
      fetch: ((url: string, init: RequestInit) => live.mf.dispatchFetch(String(url), init as never)) as never,
    }));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["ask_person", "cancel_question", "check_answer", "check_reply", "find_people"]);
    expect(tools.find((t) => t.name === "ask_person")!.annotations).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    for (const t of tools) expect(t.annotations).toMatchObject({ readOnlyHint: expect.any(Boolean), destructiveHint: expect.any(Boolean) });
  });

  test("shaky, and Linda first", async () => {
    const got = await client.callTool({ name: "check_answer", arguments: party as never });
    check = got.structuredContent;
    expect(check).toMatchObject({ verdict: "shaky", people: [{ name: "Linda Okafor" }] });
  });

  const ask = (message: string) => client.callTool({ name: "ask_person", arguments: { check_id: check.check_id, person_id: "U0LINDA", person_name: "Linda Okafor", message } });

  test("saying no on the form sends nothing", async () => {
    answer = { action: "decline" };
    expect((await ask("Which is it?")).structuredContent).toMatchObject({ status: "not_sent" });
    answer = { action: "accept", content: { send: false } };
    expect((await ask("Which is it?")).structuredContent).toMatchObject({ status: "not_sent" });
    expect(forms[0]!.message).toContain("Send this to Linda Okafor (Office Manager) on Slack");
    expect(forms[0]!.message).toContain("Which is it?");
    expect(forms[0]!.message).toContain("Linda will also see these quotes:\n- Holiday party plan: Budget is $5,000");
    expect(live.slack.filter((s) => s.method === "chat.postMessage")).toHaveLength(0);
  });

  test("saying yes sends one DM, however many times it's retried", async () => {
    answer = { action: "accept", content: { send: true } };
    const first: any = (await ask("Kyle found two budgets. Which is it?")).structuredContent;
    expect(["waiting", "scheduled"]).toContain(first.status);
    const shown = forms.length;
    await ask("Kyle found two budgets. Which is it?");
    expect(forms).toHaveLength(shown);
    await client.callTool({ name: "cancel_question", arguments: { question_id: first.question_id } });
  });
});

describe("an older app, and Slack's side", () => {
  // Working hours depend on the real clock here, so give Linda a time zone where it's mid-morning.
  // At weekends nothing sends, so those runs stop at "scheduled".
  const today = new Date();
  const weekend = [0, 6].includes(today.getUTCDay()) || ["12-25", "01-01"].includes(today.toISOString().slice(5, 10));
  let id = "";
  let dm: SlackRequest;

  test("ask, and Linda gets it", async () => {
    const offset = 11 - new Date().getUTCHours();
    const tz = offset === 0 ? "UTC" : `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}`;
    await live.event({ type: "user_change", user: { id: "U0LINDA", team_id: "T0LADDERS", tz, profile: { real_name: "Linda Okafor", title: "Office Manager" } } });
    const { data: check } = await live.oldTool(kyle, "check_answer", party);
    const { data } = await live.oldTool(kyle, "ask_person", { check_id: check.check_id, person_id: "U0LINDA", person_name: "Linda Okafor", message: "Kyle found two budgets. Which one is right?" });
    id = data.question_id;
    if (weekend) return expect(data.status).toBe("scheduled");
    dm = await live.until(() => live.slack.find((s) => s.method === "chat.postMessage" && s.body["channel"] === "U0LINDA"));
    expect(text(dm.body)).toContain("Which one is right?");
    expect(text(dm.body)).toContain("Sent by @U0KYLE");
  });

  test.skipIf(weekend)("the Reply button opens a box straight away, and her answer is saved once", async () => {
    const button = (dm.body["blocks"] as any[]).flatMap((b) => b.elements ?? []).find((e) => e.action_id === "q_reply");
    await live.action({ type: "block_actions", user: { id: "U0LINDA" }, trigger_id: "t1", actions: [button] });
    expect(live.slack.at(-1)).toMatchObject({ method: "views.open", body: { trigger_id: "t1" } });
    const thread = await live.until(() => live.slack.find((s) => s.method === "views.publish" && s.body["user_id"] === "U0LINDA"));
    expect(thread).toBeTruthy();
    const event = { type: "message", channel: "D0LINDA", channel_type: "im", user: "U0LINDA", text: "$3,500. And no karaoke this year.", ts: "18.1", thread_ts: dm.ts };
    for (let i = 0; i < 3; i++) expect((await live.event(event, "EvSame")).status).toBe(200);
    expect((await live.oldTool(kyle, "check_reply", { question_id: id })).data).toMatchObject({ status: "waiting", tell_user: expect.stringContaining("replying now") });
  });

  test("bad input is refused with a reason", async () => {
    expect(await live.oldTool(kyle, "check_answer", { question: "x" })).toMatchObject({ error: true });
    expect(await live.oldTool(kyle, "check_reply", { question_id: "q_guess" })).toMatchObject({ error: true, data: "There's no question with that ID among the ones you've asked." });
  });
});

describe("requests that aren't from Slack", () => {
  const body = JSON.stringify({ type: "event_callback", team_id: "T0LADDERS", event_id: "EvEvil", event: { type: "app_uninstalled" } });
  test("forged, altered, old and unsigned ones are refused", async () => {
    expect((await live.fromSlack("/slack/events", body, { secret: "guess" })).status).toBe(401);
    expect((await live.fromSlack("/slack/events", body, { stamp: Math.floor(Date.now() / 1000) - 301 })).status).toBe(401);
    expect((await live.fromSlack("/slack/events", body, { signature: "v0=" })).status).toBe(401);
    expect((await live.fetch("/slack/events", { method: "POST", body })).status).toBe(401);
    expect((await live.fromSlack("/slack/actions", "payload=%7B%7D", { secret: "guess" })).status).toBe(401);
    expect(await (await live.operator("status")).json()).toMatchObject({ status: "active" });
  });
  test("another workspace's events do nothing here", async () => {
    expect((await live.event({ type: "app_uninstalled" }, "EvOther", "T0OTHER")).status).toBe(200);
    expect(await (await live.operator("status")).json()).toMatchObject({ status: "active" });
  });
  test("Slack's setup check gets its challenge back", async () => {
    const got = await live.fromSlack("/slack/events", JSON.stringify({ type: "url_verification", challenge: "abc" }));
    expect(await got.text()).toBe("abc");
  });
});

describe("stopping", () => {
  test("the off switch", async () => {
    await live.operator("off");
    expect(await live.oldTool(kyle, "check_answer", party)).toMatchObject({ error: true, data: expect.stringContaining("switched off") });
    await live.operator("on");
    expect((await live.oldTool(kyle, "check_answer", party)).error).toBe(false);
  });
  test("signing out everywhere kills tokens that are still in date", async () => {
    await live.action({ type: "block_actions", user: { id: "U0KYLE" }, actions: [{ action_id: "me_sign_out", value: "x" }] });
    expect(await live.oldTool(kyle, "check_answer", party)).toMatchObject({ error: true, data: expect.stringContaining("signed out") });
    const again = await live.signIn("U0KYLE");
    kyle = again.token!;
    expect((await live.oldTool(kyle, "check_answer", party)).error).toBe(false);
  });
  test("a login that's been signed out can't be refreshed either", async () => {
    const sam = await live.signIn("U0SAM");
    const refresh = async (token: string) => live.fetch("/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: token, client_id: sam.clientId }).toString() });
    const fresh = await refresh(sam.refresh!);
    expect(fresh.status).toBe(200);
    const { refresh_token } = (await fresh.json()) as { refresh_token: string };
    expect(refresh_token).not.toBe(sam.refresh);
    await live.action({ type: "block_actions", user: { id: "U0SAM" }, actions: [{ action_id: "me_sign_out", value: "x" }] });
    const dead = await refresh(refresh_token);
    expect(dead.status).toBe(400);
    expect(await dead.json()).toMatchObject({ error: "invalid_grant" });
  });
  test("uninstalling stops everything, and delete deletes everything", async () => {
    await live.event({ type: "app_uninstalled" });
    expect(await live.oldTool(kyle, "check_answer", party)).toMatchObject({ error: true });
    expect((await live.signIn("U0KYLE")).location).toContain("not-installed");
    expect(await (await live.operator("delete-everything")).json()).toMatchObject({ status: "new" });
    expect(await (await live.operator("status")).json()).toMatchObject({ people: 0, questions: {}, waiting_to_send: 0 });
    const kv = await live.mf.getKVNamespace("OAUTH_KV");
    expect((await kv.list({ prefix: "grant:" })).keys).toEqual([]);
  });
});

test("missing settings are named in the logs and not to the world", async () => {
  const broken = await Live.start({ STATE_KEY: "short" });
  const got = await broken.fetch("/mcp");
  expect(got.status).toBe(503);
  expect(await got.text()).not.toContain("STATE_KEY");
  await broken.mf.dispose();
}, 60_000);

test("a huge request that doesn't declare its size is refused before it's all read", async () => {
  const live = await Live.start();
  for (const path of ["/slack/events", "/oauth/register"]) {
    let sent = 0;
    const chunk = new Uint8Array(1_000_000).fill(97);
    const body = new ReadableStream({ pull: (c) => (sent >= 40 ? c.close() : (sent++, c.enqueue(chunk))) });
    // Hanging up while we're still sending is a refusal too.
    const status = await live.mf.dispatchFetch(URL_BASE + path, { method: "POST", body, duplex: "half", headers: { "content-type": "application/json" } } as never).then((r) => r.status, () => "hung up");
    expect([413, "hung up"]).toContain(status);
    expect(sent).toBeLessThan(40);
  }
  await live.mf.dispose();
}, 60_000);

test("an app known by its web address gets the same warning about its name", async () => {
  const page = await consentPage({ clientName: "Claude by Anthropic", clientDomain: "claude-login.example", redirectHost: "claude-login.example", redirectIsLoopback: false } as never, "h", new Headers()).text();
  expect(page).toContain("Nobody has checked it");
});

test("a closed date that can't be read stops setup", async () => {
  const live = await Live.start();
  expect(await (await live.operator("setup", { ...TOPICS, closed: ["Christmas"] })).json()).toMatchObject({ ok: false, problem: expect.stringContaining("Christmas") });
  expect(await (await live.operator("setup", { ...TOPICS, closed: ["12-25", "2026-12-24 to 2027-01-01"] })).json()).toMatchObject({ ok: true });
  await live.mf.dispose();
}, 60_000);
