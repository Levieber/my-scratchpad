// What `pad` does to be signed in by a server through the browser: find the server's OAuth
// endpoints, register as a public client, send the person to approve, and trade the code (PKCE
// `S256`) for tokens, later replaced through the refresh token. Plain `fetch`: the same code runs
// in the CLI and in the MCP server, and none of it needs the API's own client.
import { createHash, randomBytes } from "node:crypto";

import { GRANTABLE_SCOPES, type StoredOAuth } from "@/shared/oauth";

export type Endpoints = {
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint: string;
  revocation_endpoint: string;
};

/** The server has no OAuth sign-in (it asks for no token), or isn't a scratchpad. */
export class NoOAuth extends Error {}

/** The server refused: its words, for the person to read. */
export class OAuthRefused extends Error {}

const json = async (res: Response) => {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
};

const said = (body: Record<string, unknown>, fallback: string) => {
  const words = body["error_description"] ?? body["error"];
  return typeof words === "string" ? words : fallback;
};

export const discover = async (url: string): Promise<Endpoints> => {
  let res: Response;
  try {
    res = await fetch(`${url}/.well-known/oauth-authorization-server`);
  } catch {
    throw new OAuthRefused(`Cannot reach ${url}`);
  }
  if (!res.ok) throw new NoOAuth(`${url} has no OAuth sign-in`);
  const meta = await json(res);
  const endpoints = {
    authorization_endpoint: meta["authorization_endpoint"],
    token_endpoint: meta["token_endpoint"],
    registration_endpoint: meta["registration_endpoint"],
    revocation_endpoint: meta["revocation_endpoint"],
  };
  if (Object.values(endpoints).some((value) => typeof value !== "string"))
    throw new NoOAuth(`${url} has no OAuth sign-in`);
  return endpoints as Endpoints;
};

export const pkce = () => {
  const verifier = randomBytes(48).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

/** A public client of this server, for the loopback address `pad` is listening at. */
export const register = async (endpoints: Endpoints, redirectUri: string) => {
  const res = await fetch(endpoints.registration_endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "pad",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
    }),
  });
  const body = await json(res);
  if (!res.ok || typeof body["client_id"] !== "string")
    throw new OAuthRefused(said(body, "The server refused to register pad"));
  return body["client_id"];
};

/** Everything `pad` asks to be allowed; the person sees the list and decides. */
export const authorizeUrl = (
  endpoints: Endpoints,
  params: { clientId: string; redirectUri: string; challenge: string; state: string },
) => {
  const url = new URL(endpoints.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    code_challenge: params.challenge,
    code_challenge_method: "S256",
    state: params.state,
    scope: GRANTABLE_SCOPES.join(" "),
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
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, ...fields }),
  });
  const body = await json(res);
  if (!res.ok) throw new OAuthRefused(said(body, `The server answered ${res.status}`));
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
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: current.client_id, token: current.refresh_token }),
    });
  } catch {
    // Nothing to do: the person is logging out, and the server forgets the grant on its own.
  }
};
