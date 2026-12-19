// How apps sign in: which redirect addresses may receive a code, which scopes an app may ask for,
// and how long what it is given lasts. Pure, so the server, the config and the PWA read one rule.
import { SCOPES, type Scope } from "./scopes";

export const CODE_TTL_MS = 5 * 60 * 1000;
export const ACCESS_TTL_S = 60 * 60;
// Refreshing replaces the refresh token, so an app in use never reaches this.
export const REFRESH_TTL_S = 30 * 24 * 60 * 60;

export const AUTH_METHODS = ["none", "client_secret_post", "client_secret_basic"] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * `http://` on the person's own machine: how `pad` and local apps receive a code. Always allowed,
 * whatever the allowed list says, with any port.
 */
export const isLoopbackRedirect = (uri: string) => {
  try {
    const url = new URL(uri);
    return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname) && !uri.includes("#");
  } catch {
    return false;
  }
};

// Schemes a browser handles itself rather than handing to an app: a code sent there goes nowhere
// anyone registered, or runs as a page.
const NOT_AN_APP = new Set(["javascript:", "data:", "file:", "blob:", "about:", "vbscript:"]);

/** Why `entry` can't be an allowed redirect, if it can't. */
export const redirectProblem = (entry: string) => {
  let url: URL;
  try {
    url = new URL(entry);
  } catch {
    return "is not an absolute URI";
  }
  if (entry.includes("#")) return "has a fragment";
  if (url.protocol === "http:" && !LOOPBACK_HOSTS.has(url.hostname))
    return "is http: to a host other than loopback (use https:)";
  if (NOT_AN_APP.has(url.protocol)) return `uses ${url.protocol}, which no app receives`;
  return undefined;
};

/**
 * Exact matches only: a pattern would let a code reach a path nobody checked, so a phished
 * approval can't send one anywhere else. `allowed` holds the registered custom schemes of native
 * apps and the `https:` addresses of hosted ones.
 */
export const isAllowedRedirect = (uri: string, allowed: readonly string[]) =>
  allowed.includes(uri) || isLoopbackRedirect(uri);

/**
 * The scopes an app may be granted: never the ones that manage who is signed in, or approve
 * apps, so a grant can't widen itself, and never the public ones, which everyone holds.
 */
export const GRANTABLE_SCOPES: readonly Scope[] = SCOPES.filter(
  (scope) =>
    !scope.endsWith(":public") &&
    scope !== "sessions:manage:self" &&
    scope !== "grants:manage:self" &&
    scope !== "oauth:approve:self",
);

/**
 * What a local coding agent is signed in with: reading, and writing that the trash and history can
 * undo. Deleting, sharing publicly, purging, reverting, exporting, importing and backups are left
 * out, so an agent that goes wrong (or is talked into it) can't do what can't be taken back.
 */
export const AGENT_SCOPES: readonly Scope[] = [
  "notes:read:self",
  "notes:write:self",
  "views:read:self",
  "views:write:self",
  "shares:read:self",
  "trash:read:self",
  "trash:restore:self",
  "activity:read:self",
];

const isGrantable = (scope: string): scope is Scope =>
  (GRANTABLE_SCOPES as readonly string[]).includes(scope);

/**
 * What an app that names no scope is asked for: reading and writing notes. Importing, exporting
 * and backups are broad enough that an app must say it wants them, for the person to see.
 */
const DEFAULT_SCOPES: readonly Scope[] = ["notes:read:self", "notes:write:self"];

/**
 * The scopes a `scope` parameter asks for (space-separated); none named asks for the default ones.
 * A scope that is not grantable is `invalid`, listed so the page can name it.
 */
export const readScopes = (
  param: string | null,
): { scopes: Scope[]; invalid?: undefined } | { invalid: string[] } => {
  const named = (param ?? "").split(/\s+/).filter((s) => s !== "");
  if (named.length === 0) return { scopes: [...DEFAULT_SCOPES] };
  const invalid = named.filter((s) => !isGrantable(s));
  if (invalid.length > 0) return { invalid };
  return { scopes: [...new Set(named.filter(isGrantable))] };
};

/** An app signed in with OAuth, as the API lists it. */
export type ConnectedApp = {
  id: string;
  name: string;
  scopes: Scope[];
  /** Whether its writes carry the person's name rather than the app's own. */
  as_human: boolean;
  created_at: string;
  last_used_at: string;
};

/** What the consent screen shows about a request, once the server has checked it. */
export type AuthorizationRequest = {
  client_name: string;
  /** Where the person goes back to: only its host is shown. */
  redirect_uri: string;
  scopes: Scope[];
  /** The name its writes carry when it doesn't write as the person. */
  author: string;
};

/** What `pad login` keeps of a sign-in: enough to call the API and to replace the tokens. */
export type StoredOAuth = {
  client_id: string;
  access_token: string;
  refresh_token: string;
  /** Epoch milliseconds the access token stops working. */
  expires_at: number;
};
