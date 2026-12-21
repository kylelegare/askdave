import { companyFor, type Env } from "../env.ts";
import { SlackClient } from "./client.ts";
import type { Interaction, InteractionResult, SlackEvent } from "./inbound.ts";
import { fromSlackForReal } from "./verify.ts";

const MAX_BODY = 1_000_000;

export async function slackRoute(request: Request, env: Env, path: string): Promise<Response> {
  if (request.method !== "POST") return new Response("Not found", { status: 404 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return new Response("Too big", { status: 413 });
  const body = await request.text();
  if (body.length > MAX_BODY || !(await fromSlackForReal(env.SLACK_SIGNING_SECRET, request.headers, body))) {
    return new Response("Bad signature", { status: 401 });
  }
  if (path === "/slack/events") return events(env, body);
  if (path === "/slack/actions") return interactions(env, body);
  return new Response("Not found", { status: 404 });
}

async function events(env: Env, body: string): Promise<Response> {
  const data = JSON.parse(body) as { type: string; challenge?: string; team_id?: string; event_id?: string; event?: SlackEvent };
  if (data.type === "url_verification") return new Response(data.challenge ?? "", { headers: { "content-type": "text/plain" } });
  if (data.type === "event_callback" && data.team_id && data.event_id && data.event) {
    // Only saves the event. Anything that talks to Slack happens later, in the company's alarm.
    await companyFor(env, data.team_id)?.slackEvent(data.event_id, data.event);
  }
  return new Response(null, { status: 200 });
}

async function interactions(env: Env, body: string): Promise<Response> {
  const payload = JSON.parse(new URLSearchParams(body).get("payload") ?? "{}") as Interaction & { team?: { id: string } };
  const company = payload.team?.id && payload.user?.id ? companyFor(env, payload.team.id) : undefined;
  if (!company) return new Response(null, { status: 200 });
  const { open, respond } = JSON.parse(await company.slackInteraction(payload)) as InteractionResult;
  // The trigger runs out after 3 seconds, so this one call can't wait for the alarm.
  if (open && payload.trigger_id) await new SlackClient(env.SLACK_BOT_TOKEN).send("views.open", { trigger_id: payload.trigger_id, view: open });
  return respond ? Response.json(respond) : new Response(null, { status: 200 });
}
