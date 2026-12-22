import { AuthorizationError, authorizationErrorRedirect } from "@cloudflare/workers-oauth-provider";
import { companyFor, type Env, type TokenProps } from "../env.ts";
import { consentPage, messagePage } from "./pages.ts";

/**
 * We're the OAuth server for AI apps, and Slack says who people are.
 * The OAuth library binds every step to this browser and lets it happen once.
 */

const SLACK_AUTHORIZE = "https://slack.com/openid/connect/authorize";
const SLACK_TOKEN = "https://slack.com/api/openid.connect.token";
export const CALLBACK = "/oauth/slack/callback";
export const AUTHORIZE = "/oauth/authorize";

export async function signInRoute(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  try {
    if (url.pathname === AUTHORIZE && request.method === "GET") return await consent(request, env);
    if (url.pathname === AUTHORIZE && request.method === "POST") return await toSlack(request, env);
    if (url.pathname === CALLBACK && request.method === "GET") return await fromSlack(request, env);
    return new Response("Not found", { status: 404 });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      if (error.redirectTo) return Response.redirect(error.redirectTo, 302);
      return messagePage("That link has expired", "Go back to your AI app and connect Ask Dave again.", 400);
    }
    console.error(`askdave: sign-in failed: ${error instanceof Error ? error.name : "unknown"}`);
    return messagePage("Something went wrong", "Go back to your AI app and try connecting again.", 500);
  }
}

async function consent(request: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const asked = await oauth.parseAuthRequest(request);
  const app = await oauth.describeConsent(asked);
  const { handle, headers } = await oauth.beginConsent(asked);
  return consentPage(app, handle, headers);
}

async function toSlack(request: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const form = await request.formData();
  const handle = String(form.get("handle") ?? "");
  if (form.get("choice") !== "yes") {
    const { headers } = await oauth.denyConsent(request, handle);
    return new Response(null, { status: 302, headers });
  }
  const approved = await oauth.approveConsent(request, handle);
  const nonce = crypto.randomUUID();
  const { state, headers } = await oauth.beginUpstream(approved.request, { data: { nonce }, headers: approved.headers });
  const slack = new URL(SLACK_AUTHORIZE);
  slack.search = new URLSearchParams({
    response_type: "code", scope: "openid", client_id: env.SLACK_CLIENT_ID, team: env.SLACK_TEAM_ID, redirect_uri: env.PUBLIC_URL + CALLBACK, state, nonce,
  }).toString();
  headers.set("location", slack.href);
  return new Response(null, { status: 302, headers });
}

async function fromSlack(request: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const { request: asked, data, headers } = await oauth.finishUpstream<{ nonce: string }>(request);
  const code = new URL(request.url).searchParams.get("code");
  if (!code) {
    headers.set("location", authorizationErrorRedirect(asked, "access_denied"));
    return new Response(null, { status: 302, headers });
  }
  const who = await slackIdentity(env, code, data.nonce);
  if (!who) return messagePage("Slack didn't confirm who you are", "Go back to your AI app and try connecting again.", 400, headers);

  const company = companyFor(env, who.teamId);
  const allowed = company ? await company.maySignIn(who.personId) : "not_installed";
  if (allowed === "not_installed") {
    headers.set("location", `${env.PUBLIC_URL}/not-installed`);
    return new Response(null, { status: 302, headers });
  }
  if (allowed === "not_allowed") return messagePage("Ask Dave is for full members", "Guests and people from other companies can't use it in this workspace.", 403, headers);

  const props: TokenProps = { teamId: who.teamId, personId: who.personId, signedInAt: Date.now() };
  const { redirectTo } = await oauth.completeAuthorization({ request: asked, userId: `${who.teamId}-${who.personId}`, metadata: {}, scope: asked.scope, props });
  headers.set("location", redirectTo);
  return new Response(null, { status: 302, headers });
}

/**
 * The ID token comes straight from Slack over HTTPS, in reply to our own
 * request, so OpenID Connect lets TLS stand in for checking its signature
 * (Core 1.0, section 3.1.3.7). The claims still have to be ours.
 */
async function slackIdentity(env: Env, code: string, nonce: string): Promise<{ teamId: string; personId: string } | undefined> {
  const response = await fetch(SLACK_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: env.SLACK_CLIENT_ID, client_secret: env.SLACK_CLIENT_SECRET, redirect_uri: env.PUBLIC_URL + CALLBACK }),
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
  });
  const data = (await response.json()) as { ok?: boolean; id_token?: string };
  const payload = data.ok ? data.id_token?.split(".")[1] : undefined;
  if (!payload) return undefined;
  const bytes = Uint8Array.from(atob(payload.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
  const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  const teamId = claims["https://slack.com/team_id"];
  const personId = claims["https://slack.com/user_id"];
  if (claims["iss"] !== "https://slack.com" || claims["aud"] !== env.SLACK_CLIENT_ID || claims["nonce"] !== nonce) return undefined;
  if (typeof claims["exp"] !== "number" || claims["exp"] * 1000 < Date.now()) return undefined;
  return typeof teamId === "string" && typeof personId === "string" ? { teamId, personId } : undefined;
}
