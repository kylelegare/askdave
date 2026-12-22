import type { SendResult } from "../store/company.ts";
import type { SlackUser } from "./inbound.ts";
import type { Json } from "./render.ts";

const API = "https://slack.com/api/";
const TIMEOUT = 10_000;

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Talks to Slack's Web API. The token goes in a header and never in a log. */
export class SlackClient {
  private readonly token: string;
  private readonly fetch: Fetch;

  constructor(token: string, fetcher: Fetch = (url, init) => fetch(url, init)) {
    this.token = token;
    this.fetch = fetcher;
  }

  async send(method: string, body: { [key: string]: Json }): Promise<SendResult> {
    let response: Response;
    try {
      response = await this.fetch(API + method, {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8", authorization: `Bearer ${this.token}` },
        body: JSON.stringify(body),
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      return { ok: false, retry: "unknown" };
    }
    if (response.status === 429) return { ok: false, retry: true, after: Math.max(1, Number(response.headers.get("retry-after")) || 30) * 1000 };
    if (response.status >= 500) return { ok: false, retry: "unknown" };
    let data: { ok?: boolean; error?: string; channel?: string; ts?: string };
    try {
      data = await response.json();
    } catch {
      return { ok: false, retry: "unknown" };
    }
    if (data.ok) return { ok: true, ...(typeof data.channel === "string" ? { channel: data.channel } : {}), ...(data.ts ? { ts: data.ts } : {}) };
    if (data.error === "ratelimited" || data.error === "rate_limited") return { ok: false, retry: true, after: 30_000 };
    return { ok: false, retry: false, error: data.error ?? "unknown_error" };
  }

  private async get<T>(method: string, query: Record<string, string>): Promise<T> {
    const response = await this.fetch(`${API}${method}?${new URLSearchParams(query)}`, {
      method: "GET",
      headers: { authorization: `Bearer ${this.token}` },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const data = (await response.json()) as { ok: boolean; error?: string };
    if (!data.ok) throw new Error(`Slack ${method}: ${data.error ?? response.status}`);
    return data as T;
  }

  async team(): Promise<{ teamId: string; name: string; enterprise: boolean }> {
    const data = await this.get<{ team_id: string; team: string; enterprise_id?: string }>("auth.test", {});
    return { teamId: data.team_id, name: data.team, enterprise: !!data.enterprise_id };
  }

  async users(): Promise<SlackUser[]> {
    const all: SlackUser[] = [];
    let cursor = "";
    do {
      const page = await this.get<{ members: SlackUser[]; response_metadata?: { next_cursor?: string } }>("users.list", { limit: "200", ...(cursor ? { cursor } : {}) });
      all.push(...page.members);
      cursor = page.response_metadata?.next_cursor ?? "";
    } while (cursor);
    return all;
  }

  /** When each person's current do-not-disturb window ends, if they're in one. */
  async dnd(ids: string[], now: number): Promise<Record<string, number | undefined>> {
    const data = await this.get<{ users: Record<string, { dnd_enabled: boolean; next_dnd_start_ts?: number; next_dnd_end_ts?: number }> }>("dnd.teamInfo", { users: ids.slice(0, 50).join(",") });
    return Object.fromEntries(ids.map((id) => {
      const d = data.users[id];
      const inside = d?.dnd_enabled && (d.next_dnd_start_ts ?? Infinity) * 1000 <= now && (d.next_dnd_end_ts ?? 0) * 1000 > now;
      return [id, inside ? d.next_dnd_end_ts! * 1000 : undefined];
    }));
  }
}
