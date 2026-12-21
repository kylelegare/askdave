import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { AUTHORIZE, CALLBACK, signInRoute } from "./auth/signin.ts";
import { badSettings, companyFor, type Env, type TokenProps } from "./env.ts";
import { buildServer, type Answer, type CompanyApi, type Preview } from "./mcp/server.ts";
import pkg from "./package.json" with { type: "json" };
import { slackRoute } from "./slack/routes.ts";
import type { OperatorSettings, ToolCall } from "./store/object.ts";

export { CompanyObject } from "./store/object.ts";

const DAY_SECONDS = 86_400;

/** Reached only with a valid token. The company and person come from it and nowhere else. */
const mcp = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { teamId, personId, signedInAt } = (ctx as ExecutionContext<TokenProps>).props;
    const stub = companyFor(env, teamId);
    if (!stub) return Response.json({ error: "invalid_token" }, { status: 401 });
    const call = <T>(c: ToolCall) => stub.tool({ personId, signedInAt }, c) as Promise<unknown> as Promise<Answer<T>>;
    const company: CompanyApi = {
      check: (input) => call({ tool: "check", input }),
      findPeople: (input) => call({ tool: "findPeople", input }),
      preview: (input) => call<Preview>({ tool: "preview", input }),
      ask: (input, confirmedBy) => call({ tool: "ask", input, confirmedBy }),
      checkReply: (questionId) => call({ tool: "checkReply", questionId }),
      cancel: (questionId) => call({ tool: "cancel", questionId }),
    };
    const settings = { stateKey: env.STATE_KEY, caller: `${teamId}:${personId}`, version: pkg.version };
    const quiet = () => {};
    const handler = createMcpHandler(({ era }) => buildServer(company, settings, era === "modern"), {
      responseMode: "json",
      // The SDK's own logs could include tool input, so they go nowhere.
      logger: { debug: quiet, info: quiet, warn: quiet, error: quiet, log: quiet } as never,
    });
    return handler.fetch(request);
  },
};

const everythingElse = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/slack/")) return slackRoute(request, env, path);
    if (path === AUTHORIZE || path === CALLBACK) return signInRoute(request, env);
    if (path === "/operator") return operator(request, env);
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
  },
};

async function operator(request: Request, env: Env): Promise<Response> {
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  if (request.method !== "POST" || !(await same(given, env.OPERATOR_KEY))) return new Response("Not found", { status: 404 });
  const { action, settings } = (await request.json()) as { action: string; settings?: OperatorSettings };
  return Response.json(await companyFor(env, env.SLACK_TEAM_ID)!.operator(action, settings ?? {}));
}

/** Compare without giving away how much matched. */
async function same(a: string, b: string): Promise<boolean> {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]!), 0) === 0;
}

let provider: OAuthProvider<Env> | undefined;

function oauth(env: Env): OAuthProvider<Env> {
  return (provider ??= new OAuthProvider<Env>({
    apiRoute: "/mcp",
    apiHandler: mcp,
    defaultHandler: everythingElse,
    authorizeEndpoint: AUTHORIZE,
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    clientIdMetadataDocumentEnabled: true,
    scopesSupported: ["ask", "offline_access"],
    requiredScopes: ["ask"],
    resourceMetadata: { resource: `${env.PUBLIC_URL}/mcp`, authorization_servers: [env.PUBLIC_URL], resource_name: "Ask Dave" },
    accessTokenTTL: 3600,
    refreshTokenTTL: 90 * DAY_SECONDS,
    refreshTokenIdleTTL: 30 * DAY_SECONDS,
    onError: ({ code, status }) => {
      if (status >= 500) console.error(`askdave: oauth ${code}`);
    },
  }));
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const bad = badSettings(env);
    if (bad.length > 0) {
      console.error(`askdave: missing or too short: ${bad.join(", ")}`);
      return new Response("Ask Dave isn't set up yet. The missing settings are named in the logs.", { status: 503 });
    }
    return oauth(env).fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
