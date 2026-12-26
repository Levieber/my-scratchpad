import { type Ruled, ruled } from "@/shared/domain/rules";

// How apps sign in: which redirect addresses may receive a code, which scopes an app may ask for,
// and how long what it is given lasts. Pure, so the server, the config and the PWA read one rule.
import { normalizeAuthor, normalizeName } from "./author";
import type { TokenLimit } from "./schemas";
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
export const redirectProblem = (entry: string): Ruled | undefined => {
  let url: URL;
  try {
    url = new URL(entry);
  } catch {
    return ruled("redirectNotAbsolute", entry);
  }
  if (entry.includes("#")) return ruled("redirectFragment", entry);
  if (url.protocol === "http:" && !LOOPBACK_HOSTS.has(url.hostname))
    return ruled("redirectPlainHttp", entry);
  if (NOT_AN_APP.has(url.protocol)) return ruled("redirectScheme", entry, url.protocol);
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
 * The scopes an app may be granted: never the ones that manage who is signed in, approve apps, or
 * let their holder into another account, so a grant can't widen itself, and never the public ones,
 * which everyone holds.
 */
export const GRANTABLE_SCOPES: readonly Scope[] = SCOPES.filter(
  (scope) =>
    !scope.endsWith(":public") &&
    scope !== "sessions:manage:self" &&
    scope !== "grants:manage:self" &&
    scope !== "oauth:approve:self" &&
    scope !== "tokens:manage:self" &&
    scope !== "users:reset:all",
);

/**
 * What a local coding agent is signed in with: reading, and writing that the trash and history can
 * undo, or that adds a file, which goes by itself once no note has it. Deleting, sharing publicly, purging, reverting, exporting, importing and backups are left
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
  "files:read:self",
  "files:write:self",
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

/** The path of the remote MCP server: a connector signs in for this resource (RFC 8707). */
export const MCP_PATH = "/mcp";

/**
 * The clients a local agent's one sign-in may write through: its MCP server and its `pad` share
 * it, and each request says which of the two it is (`X-Pad-Client`).
 */
export const AGENT_CLIENTS = ["mcp", "pad"] as const;

/** What a local program may ask to be recorded as, in its authorization request. */
export const HINTS = {
  author: "pad_author",
  caller: "pad_caller",
  clients: "pad_clients",
} as const;

/**
 * What of an app's authorization request the server reads. OAuth has the rest ignored, so the
 * consent screen leaves it out of the answer, where an unknown field is refused.
 */
export const AUTHORIZATION_FIELDS: readonly string[] = [
  "client_id",
  "redirect_uri",
  "response_type",
  "code_challenge",
  "code_challenge_method",
  "scope",
  "state",
  "resource",
  "limit_tag",
  ...Object.values(HINTS),
];

/** A local program's `HINTS`, as it asks for them: who to write as, and through which clients. */
export type AskedAttribution = {
  author: string;
  caller?: string | undefined;
  clients?: readonly string[] | undefined;
};

/** What an app's writes are recorded as: bound to its sign-in, whatever its requests say. */
export type Attribution = {
  author: string;
  /** The program driving the client; null when the app is the client itself. */
  caller: string | null;
  /** One is what every write says; of several, a request names one; none leaves it unsaid. */
  allowed_clients: string[];
};

/** The client a write came through: what the sign-in allows, or null when it says neither. */
export const clientOf = (allowed: readonly string[], asked: string | null) =>
  allowed.length === 1 ? allowed[0]! : asked !== null && allowed.includes(asked) ? asked : null;

// `pwa` is never an app, `mcp` is one only when it signs in for that resource, and `pad` runs on
// the person's own machine: an app that merely goes by one of these names isn't it.
const ownClient = (name: string, local: boolean) => {
  const slug = normalizeName(name);
  return slug === null || slug === "pwa" || slug === "mcp" || (slug === "pad" && !local)
    ? []
    : [slug];
};

/**
 * What an app asking to sign in would be recorded as, for the person to see and change the author
 * of. Only a program on their own machine may claim an agent author, caller, or clients (a setup
 * names the agent it is for). Any allowed app may pass `pad_author=human` to pre-select "You" on
 * the consent screen; the person still confirms it before approving.
 */
export const attributionOf = ({
  name,
  redirectUri,
  forMcp,
  hints,
}: {
  name: string;
  redirectUri: string;
  /** Whether it signs in for the remote MCP server. */
  forMcp: boolean;
  hints: { author: string | null; caller: string | null; clients: string | null };
}): Attribution => {
  const local = isLoopbackRedirect(redirectUri);
  const hint = (value: string | null) => normalizeName((local && value) || undefined);
  const wantsHuman = normalizeName(hints.author ?? undefined) === "human";
  const wanted = wantsHuman ? "human" : hint(hints.author);
  const author = wanted === "human" ? wanted : normalizeAuthor(wanted ?? name);
  if (forMcp) {
    // A hosted connector is known by where it runs, which the allowed redirects vouch for; its
    // name is only what it says. A local one has no such place.
    const { protocol, host } = new URL(redirectUri);
    const caller = normalizeName(protocol === "https:" ? host : name);
    return { author, caller, allowed_clients: ["mcp"] };
  }
  const asked = (local && hints.clients?.split(/\s+/).filter(Boolean)) || [];
  if (asked.length > 0 && asked.every((c) => (AGENT_CLIENTS as readonly string[]).includes(c)))
    return { author, caller: hint(hints.caller), allowed_clients: [...new Set(asked)] };
  return { author, caller: null, allowed_clients: ownClient(name, local) };
};

/** An app signed in with OAuth, as the API lists it. */
export type ConnectedApp = Attribution & {
  id: string;
  name: string;
  scopes: Scope[];
  /** Whether its writes carry the person's name rather than the app's own. */
  as_human: boolean;
  created_at: string;
  last_used_at: string;
  /** The notes it is held to; null when it reaches the whole account. */
  limit: TokenLimit | null;
};

/** What the consent screen shows about a request, once the server has checked it. */
export type AuthorizationRequest = Attribution & {
  client_name: string;
  /** Where the person goes back to: only its host is shown. */
  redirect_uri: string;
  scopes: Scope[];
  /** Whether it asks to write as the person; `author` is what it writes as otherwise. */
  as_human: boolean;
};

/** A user-trusted exact OAuth redirect URI added from Account & access › Connected apps. */
export type UserRedirect = { id: string; redirect_uri: string; created_at: string };

/** Effective OAuth redirect allowlist for the signed-in account: env baseline plus user entries. */
export type OAuthRedirects = { env: string[]; user: UserRedirect[] };

/** What `pad login` keeps of a sign-in: enough to call the API and to replace the tokens. */
export type StoredOAuth = {
  client_id: string;
  access_token: string;
  refresh_token: string;
  /** Epoch milliseconds the access token stops working. */
  expires_at: number;
};
