import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { CompanyObject } from "./store/object.ts";

export interface Env {
  COMPANY: DurableObjectNamespace<CompanyObject>;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  ASSETS?: Fetcher;
  /** Requests a minute, per address or per person. Missing in local tests. */
  RATE?: RateLimit;

  /** Where this runs, with no trailing slash. */
  PUBLIC_URL: string;
  /** The one workspace this deployment serves. See DECISIONS.md. */
  SLACK_TEAM_ID: string;
  SLACK_CLIENT_ID: string;

  // Secrets
  SLACK_CLIENT_SECRET: string;
  SLACK_SIGNING_SECRET: string;
  SLACK_BOT_TOKEN: string;
  /** Signs confirmations. At least 32 characters. */
  STATE_KEY: string;
  /** Guards /operator. At least 32 characters. */
  OPERATOR_KEY: string;
}

const NEEDED = ["PUBLIC_URL", "SLACK_TEAM_ID", "SLACK_CLIENT_ID", "SLACK_CLIENT_SECRET", "SLACK_SIGNING_SECRET", "SLACK_BOT_TOKEN", "STATE_KEY", "OPERATOR_KEY"] as const;

/** Names of settings that are missing or too weak. Never their values. */
export function badSettings(env: Env): string[] {
  return NEEDED.filter((key) => !env[key] || ((key === "STATE_KEY" || key === "OPERATOR_KEY") && env[key].length < 32));
}

/** The only place that decides which company a request is about. */
export function companyFor(env: Env, teamId: string): DurableObjectStub<CompanyObject> | undefined {
  if (teamId !== env.SLACK_TEAM_ID) return undefined;
  return env.COMPANY.get(env.COMPANY.idFromName(teamId));
}

/** Who a token belongs to. Set at sign-in, encrypted inside the token's grant. */
export interface TokenProps {
  teamId: string;
  personId: string;
  signedInAt: number;
}
