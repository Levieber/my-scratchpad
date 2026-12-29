// What `pad` does to be signed in by a server through the browser: find the server's OAuth
// endpoints, register as a public client, send the person to approve, and trade the code (PKCE
// `S256`) for tokens, later replaced through the refresh token. Plain `fetch`: the same code runs
// in the CLI and in the MCP server, and none of it needs the API's own client.
import { createHash, randomBytes } from "node:crypto";

import {
  type AskedAttribution,
  GRANTABLE_SCOPES,
  HINTS,
  type StoredOAuth,
} from "@/modules/access/domain/oauth";
import { REQUEST_ID_HEADER, withRequestId } from "@/shared/domain/operations";

export type Endpoints = {
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint: string;
  revocation_endpoint: string;
  /** The scopes this server knows, when it says: asking for another refuses the whole sign-in. */
  scopes_supported?: readonly string[];
};

/** The server has no OAuth sign-in (it asks for no token), or isn't a scratchpad. */
export class NoOAuth extends Error {}

/** The server refused: its words, for the person to read, and OAuth's `error` code if it sent one. */
export class OAuthRefused extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** A sign-in the server no longer holds: only the person can make another. */
export const isEnded = (error: unknown) =>
  error instanceof NoOAuth ||
  (error instanceof OAuthRefused && ["invalid_grant", "invalid_client"].includes(error.code ?? ""));

// No request waits longer than this, so a lock held across two of them never goes stale under it.
const LIMIT = AbortSignal.timeout.bind(AbortSignal, 10_000);

const json = async (res: Response) => {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
};

/** What the server says of a refusal, with its request's id. */
const said = (res: Response, body: Record<string, unknown>, fallback: string) => {
  const words = body["error_description"] ?? body["error"];
  return withRequestId(
    typeof words === "string" ? words : fallback,
    res.headers.get(REQUEST_ID_HEADER),
  );
};

export const discover = async (url: string): Promise<Endpoints> => {
  let res: Response;
  try {
    res = await fetch(`${url}/.well-known/oauth-authorization-server`, { signal: LIMIT() });
  } catch {
    throw new OAuthRefused(`Cannot reach ${url}`);
  }
  // Only "not found" says there is no sign-in here; a server failing for a moment is not that.
  if (res.status === 404) throw new NoOAuth(`${url} has no OAuth sign-in`);
  if (!res.ok) throw new OAuthRefused(`${url} answered ${res.status}`);
  const meta = await json(res);
  const endpoints = {
    authorization_endpoint: meta["authorization_endpoint"],
    token_endpoint: meta["token_endpoint"],
    registration_endpoint: meta["registration_endpoint"],
    revocation_endpoint: meta["revocation_endpoint"],
  };
  if (Object.values(endpoints).some((value) => typeof value !== "string"))
    throw new NoOAuth(`${url} has no OAuth sign-in`);
  const scopes = meta["scopes_supported"];
  return {
    ...(endpoints as Endpoints),
    ...(Array.isArray(scopes) && { scopes_supported: scopes.map(String) }),
  };
};

export const pkce = () => {
  const verifier = randomBytes(48).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

/** A public client of this server, for the loopback address `pad` is listening at. */
export const register = async (endpoints: Endpoints, redirectUri: string, name = "pad") => {
  const res = await fetch(endpoints.registration_endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: LIMIT(),
    body: JSON.stringify({
      client_name: name,
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
    }),
  });
  const body = await json(res);
  if (!res.ok || typeof body["client_id"] !== "string")
    throw new OAuthRefused(said(res, body, "The server refused to register pad"));
  return body["client_id"];
};

/** What is asked to be allowed (everything `pad` can be given, unless named); the person sees the list and decides. */
export const authorizeUrl = (
  endpoints: Endpoints,
  params: {
    clientId: string;
    redirectUri: string;
    challenge: string;
    state: string;
    scopes?: readonly string[] | undefined;
    writes?: AskedAttribution | undefined;
  },
) => {
  const url = new URL(endpoints.authorization_endpoint);
  const { author, caller, clients } = params.writes ?? {};
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    code_challenge: params.challenge,
    code_challenge_method: "S256",
    state: params.state,
    scope: (params.scopes ?? GRANTABLE_SCOPES).join(" "),
    ...(author && { [HINTS.author]: author }),
    ...(caller && { [HINTS.caller]: caller }),
    ...(clients && { [HINTS.clients]: clients.join(" ") }),
  }).toString();
  return url.toString();
};

const stored = (clientId: string, body: Record<string, unknown>, now: number): StoredOAuth => {
  const access = body["access_token"];
  const refresh = body["refresh_token"];
  const seconds = body["expires_in"];
  if (typeof access !== "string" || typeof refresh !== "string")
    throw new OAuthRefused("The server's answer carried no tokens");
  return {
    client_id: clientId,
    access_token: access,
    refresh_token: refresh,
    expires_at: now + (typeof seconds === "number" ? seconds : 3600) * 1000,
  };
};

const tokenRequest = async (endpoints: Endpoints, clientId: string, fields: object) => {
  const res = await fetch(endpoints.token_endpoint, {
    signal: LIMIT(),
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, ...fields }),
  });
  const body = await json(res);
  if (!res.ok)
    throw new OAuthRefused(
      said(res, body, `The server answered ${res.status}`),
      typeof body["error"] === "string" ? body["error"] : undefined,
    );
  return stored(clientId, body, Date.now());
};

export const exchangeCode = (
  endpoints: Endpoints,
  params: { clientId: string; code: string; redirectUri: string; verifier: string },
) =>
  tokenRequest(endpoints, params.clientId, {
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: params.redirectUri,
    code_verifier: params.verifier,
  });

/** New tokens for the refresh token. It is single-use: the old one is dead after this. */
export const refreshTokens = async (url: string, current: StoredOAuth) =>
  tokenRequest(await discover(url), current.client_id, {
    grant_type: "refresh_token",
    refresh_token: current.refresh_token,
  });

/** Ends the grant at the server; a server that can't be reached is left to expire it. */
export const revoke = async (url: string, current: StoredOAuth) => {
  try {
    const endpoints = await discover(url);
    await fetch(endpoints.revocation_endpoint, {
      signal: LIMIT(),
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: current.client_id, token: current.refresh_token }),
    });
  } catch {
    // Nothing to do: the person is logging out, and the server forgets the grant on its own.
  }
};

/**
 * Where a sign-in is kept, for every process that uses it: a refresh token works once, so they
 * renew one at a time, under `withLock`, and read what another left before spending theirs.
 */
export type SignInStore = {
  withLock: <A>(run: () => Promise<A>) => Promise<A>;
  read: () => Promise<StoredOAuth | undefined>;
  write: (next: StoredOAuth) => Promise<void>;
};

/**
 * New tokens for the sign-in whose refresh token is `held`: the ones another process already made
 * if it got there first and they still last, else a refresh, kept in `store`. `undefined` when
 * there is no sign-in to keep (signed out, or the server ended it): the person has to sign in
 * again. A refresh that failed for another reason (no network, a server error) throws: the sign-in
 * may be fine, and saying otherwise would send the person to make a new one.
 */
export const renewHeld = (
  store: SignInStore,
  url: string,
  held: string,
): Promise<StoredOAuth | undefined> =>
  store.withLock(async () => {
    const kept = await store.read();
    if (!kept) return undefined;
    // Another process may have renewed it hours ago: what it left has then ended as well.
    if (kept.refresh_token !== held && kept.expires_at > Date.now()) return kept;
    try {
      const next = await refreshTokens(url, kept);
      // The person may have signed in again, or out, while the server answered: theirs stands.
      const now = await store.read();
      if (now?.refresh_token !== kept.refresh_token) return now;
      await store.write(next);
      return next;
    } catch (error) {
      if (isEnded(error)) return undefined;
      throw error;
    }
  });
