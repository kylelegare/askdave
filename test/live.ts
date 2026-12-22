import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare, Response as MfResponse, type Request as MfRequest } from "miniflare";
import { createHmac } from "node:crypto";
import { PEOPLE, TEAM } from "../sim/fixtures/company.ts";

export const URL_BASE = "https://askdave.test";
export const SECRETS = {
  SLACK_CLIENT_SECRET: "client-secret", SLACK_SIGNING_SECRET: "signing-secret", SLACK_BOT_TOKEN: "xoxb-test-token",
  STATE_KEY: "s".repeat(32), OPERATOR_KEY: "o".repeat(32),
};

export interface SlackRequest {
  method: string;
  body: Record<string, unknown>;
  /** What we said the message's ID was. */
  ts: string;
}

/** The real Worker in Cloudflare's own runtime, with only Slack replaced. */
export class Live {
  readonly slack: SlackRequest[] = [];
  /** Who the pretend Slack says is signing in next. */
  identity: Record<string, unknown> = {};
  members: Record<string, unknown>[] = PEOPLE.map((p) => ({ id: p.slackId, team_id: TEAM, tz: "UTC", profile: { real_name: p.name, title: p.title } }));
  private serial = 0;
  private constructor(readonly mf: Miniflare) {}

  static async start(vars: Record<string, string> = {}): Promise<Live> {
    const bundle = await build({ entryPoints: ["worker.ts"], bundle: true, format: "esm", target: "es2023", write: false, conditions: ["workerd", "worker", "browser"], external: ["cloudflare:*", "node:*"] });
    let live: Live;
    const mf = new Miniflare(convertV4MiniflareOptions({
      modules: [{ type: "ESModule", path: "worker.js", contents: bundle.outputFiles[0]!.text }],
      compatibilityDate: "2026-12-01",
      compatibilityFlags: ["global_fetch_strictly_public"],
      durableObjects: { COMPANY: { className: "CompanyObject", useSQLite: true } },
      kvNamespaces: ["OAUTH_KV"],
      bindings: { PUBLIC_URL: URL_BASE, SLACK_TEAM_ID: TEAM, SLACK_CLIENT_ID: "client-id", ...SECRETS, ...vars },
      outboundService: (request: MfRequest) => live.answerAsSlack(request),
    }));
    live = new Live(mf);
    await mf.ready;
    return live;
  }

  private async answerAsSlack(request: MfRequest): Promise<MfResponse> {
    const url = new URL(request.url);
    if (url.hostname !== "slack.com") return new MfResponse("blocked", { status: 599 });
    const method = url.pathname.replace("/api/", "");
    if (method === "openid.connect.token") {
      const claims = Buffer.from(JSON.stringify(this.identity)).toString("base64url");
      return MfResponse.json({ ok: true, id_token: `x.${claims}.x` });
    }
    if (request.headers.get("authorization") !== `Bearer ${SECRETS.SLACK_BOT_TOKEN}`) return MfResponse.json({ ok: false, error: "invalid_auth" });
    if (method === "auth.test") return MfResponse.json({ ok: true, team_id: TEAM, team: "Pretty Good Ladders" });
    if (method === "users.list") return MfResponse.json({ ok: true, members: this.members });
    if (method === "dnd.teamInfo") return MfResponse.json({ ok: true, users: {} });
    const body = (await request.json()) as Record<string, unknown>;
    const ts = `17.${String(++this.serial).padStart(6, "0")}`;
    this.slack.push({ method, body, ts });
    return MfResponse.json({ ok: true, channel: `D${String(body["channel"] ?? "").slice(1)}`, ts });
  }

  fetch(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
    return this.mf.dispatchFetch(URL_BASE + path, { redirect: "manual", ...init });
  }

  async operator(action: string, settings: object = {}, key = SECRETS.OPERATOR_KEY) {
    return this.fetch("/operator", { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ action, settings }) });
  }

  fromSlack(path: string, body: string, over: { stamp?: number; secret?: string; signature?: string } = {}) {
    const stamp = over.stamp ?? Math.floor(Date.now() / 1000);
    const signature = over.signature ?? `v0=${createHmac("sha256", over.secret ?? SECRETS.SLACK_SIGNING_SECRET).update(`v0:${stamp}:${body}`).digest("hex")}`;
    return this.fetch(path, {
      method: "POST",
      headers: { "x-slack-request-timestamp": String(stamp), "x-slack-signature": signature, "content-type": path.endsWith("actions") ? "application/x-www-form-urlencoded" : "application/json" },
      body,
    });
  }

  event(event: object, id = `Ev${++this.serial}`, team = TEAM) {
    return this.fromSlack("/slack/events", JSON.stringify({ type: "event_callback", team_id: team, event_id: id, event }));
  }

  action(payload: object, team = TEAM) {
    return this.fromSlack("/slack/actions", new URLSearchParams({ payload: JSON.stringify({ team: { id: team }, ...payload }) }).toString());
  }

  /** Wait for something the company's alarm does. */
  async until<T>(look: () => T | undefined | false): Promise<T> {
    for (let i = 0; i < 100; i++) {
      const found = look();
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Never happened. Slack saw: ${JSON.stringify(this.slack.map((s) => s.method))}`);
  }

  /** The whole sign-in, as a browser and an AI app would do it. */
  async signIn(personId: string, over: { team?: string; claims?: object; dropCookies?: boolean } = {}): Promise<{ status: number; location: string; body: string; token?: string; refresh?: string; clientId: string }> {
    const redirect = "https://claude.ai/api/mcp/auth_callback";
    const registered = await this.fetch("/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Claude <b>", redirect_uris: [redirect], token_endpoint_auth_method: "none" }) });
    const { client_id: clientId } = (await registered.json()) as { client_id: string };
    const verifier = "v".repeat(64);
    const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))).toString("base64url");
    const query = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirect, scope: "ask offline_access", state: "app-state", code_challenge: challenge, code_challenge_method: "S256", resource: `${URL_BASE}/mcp` });
    const cookies = new Map<string, string>();
    const keep = (r: { headers: { getSetCookie(): string[] } }) => r.headers.getSetCookie().forEach((c) => cookies.set(c.split("=")[0]!, c.split(";")[0]!));
    const jar = () => (over.dropCookies ? "" : [...cookies.values()].join("; "));

    const page = await this.fetch(`/oauth/authorize?${query}`);
    keep(page);
    const html = await page.text();
    const handle = /name="handle" value="([^"]+)"/.exec(html)?.[1] ?? "";
    const yes = await this.fetch("/oauth/authorize", { method: "POST", headers: { cookie: jar(), origin: URL_BASE, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ handle, choice: "yes" }).toString() });
    keep(yes);
    if (!yes.headers.get("location")) return { status: yes.status, location: "", body: await yes.text(), clientId };
    const slack = new URL(yes.headers.get("location")!);
    this.identity = {
      iss: "https://slack.com", aud: "client-id", exp: Math.floor(Date.now() / 1000) + 300, nonce: slack.searchParams.get("nonce"),
      "https://slack.com/team_id": over.team ?? TEAM, "https://slack.com/user_id": personId, ...over.claims,
    };
    const back = await this.fetch(`/oauth/slack/callback?${new URLSearchParams({ code: "slack-code", state: slack.searchParams.get("state")! })}`, { headers: { cookie: jar() } });
    const location = back.headers.get("location") ?? "";
    const code = location.startsWith(redirect) ? new URL(location).searchParams.get("code") : null;
    if (!code) return { status: back.status, location, body: await back.text(), clientId };
    const token = await this.fetch("/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: redirect, code_verifier: verifier, resource: `${URL_BASE}/mcp` }).toString() });
    const data = (await token.json()) as { access_token?: string; refresh_token?: string };
    return { status: back.status, location, body: html, clientId, ...(data.access_token ? { token: data.access_token } : {}), ...(data.refresh_token ? { refresh: data.refresh_token } : {}) };
  }

  /** A tool call from an app that still speaks the 2025 protocol. */
  async oldTool(token: string, name: string, args: object): Promise<{ status: number; data: any; error?: boolean }> {
    const response = await this.fetch("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    const raw = await response.text();
    if (response.status !== 200) return { status: response.status, data: raw };
    const message = JSON.parse(/^data: (.*)$/m.exec(raw)?.[1] ?? raw);
    return { status: 200, data: message.result?.structuredContent ?? message.result?.content?.[0]?.text ?? message.error, error: message.result?.isError ?? !!message.error };
  }
}
