// The API server as an OAuth 2.1 authorization server: discovery (RFC 8414), dynamic client
// registration (RFC 7591), the authorization code flow with PKCE `S256` required of every client,
// refresh tokens replaced on use (and a replayed one ending its grant), and revocation (RFC 7009).
// A person approves in the PWA, signed in with their session, so a grant never holds more than the
// scopes an app may be given (access/domain/oauth.ts). The token endpoints answer in OAuth's error shape
// (`{ error, error_description }`) since OAuth clients read that; the routes the PWA calls answer
// in the API's.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { json, noContent, readJson, refuse, routeId } from "@/app/server/http";
import { bodyProblems } from "@/app/server/request-problems";
import type { resourceWith } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import { normalizeAuthor, normalizeName } from "@/modules/access/domain/author";
import { limitRefusal } from "@/modules/access/domain/limit";
import {
  ACCESS_TTL_S,
  attributionOf,
  AUTH_METHODS,
  type AuthMethod,
  type AuthorizationRequest,
  CODE_TTL_MS,
  GRANTABLE_SCOPES,
  HINTS,
  isAllowedRedirect,
  MCP_PATH,
  type OAuthRedirects,
  readScopes,
  redirectProblem,
} from "@/modules/access/domain/oauth";
import { GivenLimit } from "@/modules/access/domain/schemas";
import { intersectScopes } from "@/modules/access/domain/scopes";
import { isObject } from "@/modules/views/domain/layouts";
import { type RuleName, ruled } from "@/shared/domain/rules";

import { hashOpaqueToken } from "./auth";

// RFC 7636: 43 to 128 unreserved characters, for the verifier and (base64url of a SHA-256) the
// challenge alike.
const PKCE = /^[\w.~-]{43,128}$/;
const MAX_REDIRECTS = 10;
const NO_STORE = { "cache-control": "no-store", pragma: "no-cache" };

// What a stranger sent, as it is logged: no control characters, and not unbounded.
const printable = (value: string) =>
  Array.from(value.slice(0, 200), (c) => (c < " " || c === "\u007f" ? "?" : c)).join("");

const randomToken = (prefix: string) => `${prefix}${randomBytes(32).toString("base64url")}`;

const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

const sameSecret = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

const oauthError = (
  status: number,
  error: string,
  description: string,
  headers: Record<string, string> = {},
) =>
  HttpServerResponse.jsonUnsafe(
    { error, error_description: description },
    { status, headers: { ...NO_STORE, ...headers } },
  );

const decodeFormPart = (part: string) => decodeURIComponent(part.replace(/\+/g, " "));

/** `client_id:client_secret` from HTTP Basic, each form-encoded as RFC 6749 §2.3.1 asks. */
const basicCredentials = (header: string | undefined) => {
  const match = /^Basic\s+(\S+)$/i.exec(header ?? "");
  if (!match?.[1]) return undefined;
  const decoded = Buffer.from(match[1], "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  if (colon < 0) return undefined;
  try {
    return {
      id: decodeFormPart(decoded.slice(0, colon)),
      secret: decodeFormPart(decoded.slice(colon + 1)),
    };
  } catch {
    return undefined;
  }
};

// A body that can't be read is the client's problem; anything else is ours, and logged.
const guarded = <E, R>(
  handler: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
): Effect.Effect<HttpServerResponse.HttpServerResponse, never, R> =>
  handler.pipe(
    Effect.catch(() => Effect.succeed(oauthError(400, "invalid_request", "Unreadable request"))),
    Effect.catchDefect((defect) =>
      Effect.as(
        Effect.logError("oauth", defect),
        oauthError(500, "server_error", "Internal error"),
      ),
    ),
  );

const bad = (rule: RuleName, ...params: string[]) =>
  refuse("invalidAuthorization", 400, ruled(rule, ...params));

const readLimit = Schema.decodeUnknownOption(GivenLimit);

const readFields = (body: unknown) => {
  const q = new URLSearchParams();
  if (isObject(body))
    for (const [name, value] of Object.entries(body))
      if (typeof value === "string") q.set(name, value);
  return q;
};

const redirectTo = (
  redirectUri: string,
  params: Record<string, string | undefined>,
  origin: string,
) => {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(params))
    if (value !== undefined) url.searchParams.set(name, value);
  url.searchParams.set("iss", origin);
  return url.toString();
};

const tokenResponse = (access: string, refresh: string, scopes: readonly string[]) =>
  HttpServerResponse.jsonUnsafe(
    {
      access_token: access,
      token_type: "Bearer",
      expires_in: ACCESS_TTL_S,
      refresh_token: refresh,
      scope: scopes.join(" "),
    },
    { headers: NO_STORE },
  );

/** Who the person said the app writes as: themselves, or the name they left or typed for it. */
const chosenAuthor = (fields: URLSearchParams, suggested: string) => {
  const typed = normalizeName(fields.get("author") ?? undefined);
  if (fields.get("as") === "human" || typed === "human") return "human";
  return typed === null ? suggested : normalizeAuthor(typed);
};

export const oauthRoutes = (
  resource: ReturnType<typeof resourceWith>,
  store: Store["Service"],
  auth: boolean,
  publicUrl: string | undefined,
  redirects: readonly string[],
) => {
  // Apps sign in with a person who proved who they are: a server without auth has no one to ask.
  if (!auth) return [];
  const request = HttpServerRequest.HttpServerRequest;
  const hashed = hashOpaqueToken;
  const issuer = Effect.map(request, (req) => publicUrl ?? new URL(req.originalUrl).origin);

  const metadata = Effect.gen(function* () {
    const origin = yield* issuer;
    return HttpServerResponse.jsonUnsafe({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      revocation_endpoint: `${origin}/oauth/revoke`,
      scopes_supported: GRANTABLE_SCOPES,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: AUTH_METHODS,
      revocation_endpoint_auth_methods_supported: AUTH_METHODS,
      authorization_response_iss_parameter_supported: true,
    });
  });

  const register = Effect.gen(function* () {
    const req = yield* request;
    let body: unknown;
    try {
      body = JSON.parse(yield* req.text);
    } catch {
      return oauthError(400, "invalid_client_metadata", "The body must be JSON");
    }
    if (!isObject(body))
      return oauthError(400, "invalid_client_metadata", "The body must be a JSON object");
    const uris = body["redirect_uris"];
    if (
      !Array.isArray(uris) ||
      uris.length === 0 ||
      uris.length > MAX_REDIRECTS ||
      !uris.every((u): u is string => typeof u === "string" && u.length <= 2048)
    )
      return oauthError(
        400,
        "invalid_redirect_uri",
        `redirect_uris must be a list of 1 to ${MAX_REDIRECTS} URLs`,
      );
    const name =
      (typeof body["client_name"] === "string" ? body["client_name"].trim().slice(0, 100) : "") ||
      "Unnamed app";
    const problemUri = uris.find((u) => redirectProblem(u) !== undefined);
    if (problemUri !== undefined) {
      const { message } = redirectProblem(problemUri)!;
      yield* Effect.logWarning("oauth registration refused").pipe(
        Effect.annotateLogs({ client: printable(name), redirectUri: printable(problemUri) }),
      );
      return oauthError(400, "invalid_redirect_uri", message);
    }
    // RFC 7591's default is client_secret_basic.
    const method = body["token_endpoint_auth_method"] ?? "client_secret_basic";
    if (!AUTH_METHODS.includes(method as AuthMethod))
      return oauthError(
        400,
        "invalid_client_metadata",
        `token_endpoint_auth_method must be one of ${AUTH_METHODS.join(", ")}`,
      );
    const authMethod = method as AuthMethod;
    const secret = authMethod === "none" ? undefined : randomToken("padcs_");
    const id = yield* store.registerClient({
      name,
      redirectUris: uris,
      authMethod,
      secretHash: secret === undefined ? null : hashed(secret),
    });
    if (id === undefined)
      return oauthError(503, "temporarily_unavailable", "Too many apps are registered");
    yield* Effect.logInfo("oauth client registered").pipe(
      Effect.annotateLogs({ client: printable(name), redirectUris: uris.map(printable) }),
    );
    return HttpServerResponse.jsonUnsafe(
      {
        client_id: id,
        client_id_issued_at: Math.floor((yield* Clock.currentTimeMillis) / 1000),
        ...(secret !== undefined && { client_secret: secret, client_secret_expires_at: 0 }),
        client_name: name,
        redirect_uris: uris,
        token_endpoint_auth_method: authMethod,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      },
      { status: 201, headers: NO_STORE },
    );
  });

  // What the authorization request asks, checked: the same for the page's look (GET) and the
  // person's answer (POST). Nothing goes back to the app until it and its redirect are known to be
  // genuine, so every fault is told to the person, on the screen, and none redirects. Requested
  // scopes are capped to the approving user's current role so a member can never mint admin scopes.
  const checkAuthorization = (q: URLSearchParams) =>
    Effect.gen(function* () {
      const client = yield* store.oauthClient(q.get("client_id") ?? "");
      if (Option.isNone(client)) return yield* bad("appUnknown");
      const registered = client.value.redirect_uris;
      const asked = q.get("redirect_uri") ?? (registered.length === 1 ? registered[0] : undefined);
      if (!asked || !registered.includes(asked)) return yield* bad("appRedirect");
      const userStore = yield* UserStore;
      const userRedirects = (yield* userStore.redirects).map((r) => r.redirect_uri);
      if (!isAllowedRedirect(asked, [...redirects, ...userRedirects]))
        return yield* bad("appRedirectUntrusted", asked);
      if (q.get("response_type") !== "code") return yield* bad("appFlow");
      const challenge = q.get("code_challenge") ?? "";
      if (q.get("code_challenge_method") !== "S256" || !PKCE.test(challenge))
        return yield* bad("appPkce");
      const scopes = readScopes(q.get("scope"));
      if (scopes.invalid) return yield* bad("appScopes", scopes.invalid.join(", "));
      const role = yield* store.roleOf(userStore.userId);
      if (Option.isNone(role)) return yield* refuse("unauthorized", 401);
      const effective = intersectScopes(scopes.scopes, role.value.scopes);
      if (effective.length === 0) return yield* bad("appRole");
      const { name } = client.value;
      const { author, ...from } = attributionOf({
        name,
        redirectUri: asked,
        forMcp: q.get("resource")?.replace(/\/$/, "") === `${yield* issuer}${MCP_PATH}`,
        hints: {
          author: q.get(HINTS.author),
          caller: q.get(HINTS.caller),
          clients: q.get(HINTS.clients),
        },
      });
      const asHuman = author === "human";
      const shown: AuthorizationRequest = {
        client_name: name,
        redirect_uri: asked,
        scopes: effective,
        as_human: asHuman,
        author: asHuman ? normalizeAuthor(name) : author,
        ...from,
      };
      return { client: client.value, redirectUri: asked, challenge, shown };
    });

  /** The client of a token or revocation request, authenticated as it registered. */
  const authenticate = (form: URLSearchParams, authorization: string | undefined) =>
    Effect.gen(function* () {
      const basic = basicCredentials(authorization);
      const challenge = basic ? { "www-authenticate": 'Basic realm="scratchpad"' } : undefined;
      if (basic && form.has("client_id") && form.get("client_id") !== basic.id)
        return { failure: oauthError(400, "invalid_request", "Two different client ids") };
      const clientId = basic?.id ?? form.get("client_id") ?? "";
      const client = yield* store.oauthClient(clientId);
      if (Option.isNone(client))
        return {
          failure: oauthError(401, "invalid_client", "Unknown client: connect again", challenge),
        };
      if (client.value.secret_hash !== null) {
        const given = basic?.secret ?? form.get("client_secret") ?? "";
        if (!sameSecret(hashed(given), client.value.secret_hash))
          return { failure: oauthError(401, "invalid_client", "Wrong client secret", challenge) };
      }
      return { client: client.value };
    });

  const tokenEndpoint = Effect.gen(function* () {
    const req = yield* request;
    const form = new URLSearchParams(yield* req.text);
    const who = yield* authenticate(form, req.headers["authorization"]);
    if (!who.client) return who.failure;
    const client = who.client;
    const access = randomToken("padat_");
    const refresh = randomToken("padrt_");
    const pair = { hash: hashed(access), ttlS: ACCESS_TTL_S };

    switch (form.get("grant_type")) {
      case "authorization_code": {
        const spent = yield* store.spendCode(hashed(form.get("code") ?? ""));
        const verifier = form.get("code_verifier") ?? "";
        const redirectUri = form.get("redirect_uri");
        if (
          Option.isNone(spent) ||
          spent.value.client_id !== client.id ||
          (redirectUri !== null && redirectUri !== spent.value.redirect_uri) ||
          !PKCE.test(verifier) ||
          !sameSecret(s256(verifier), spent.value.challenge)
        )
          return oauthError(400, "invalid_grant", "The code is unknown, expired or not yours");
        // Checked again here against env baseline + the approving user's trusted redirects, so
        // removing an entry locks out pending codes for it immediately.
        const ownerRedirects = (yield* store.redirectsFor(spent.value.owner_id)).map(
          (r) => r.redirect_uri,
        );
        if (!isAllowedRedirect(spent.value.redirect_uri, [...redirects, ...ownerRedirects]))
          return oauthError(
            400,
            "unauthorized_client",
            "This server no longer sends codes to this app's redirect URI: connect again",
          );
        const role = yield* store.roleOf(spent.value.owner_id);
        if (Option.isNone(role))
          return oauthError(400, "invalid_grant", "The grant's owner has no role");
        yield* store.createGrant(client.id, spent.value, pair, hashed(refresh));
        return tokenResponse(
          access,
          refresh,
          intersectScopes(spent.value.scopes, role.value.scopes),
        );
      }
      case "refresh_token": {
        const rotated = yield* store.rotateRefresh(
          client.id,
          hashed(form.get("refresh_token") ?? ""),
          pair,
          hashed(refresh),
        );
        if (typeof rotated === "string") {
          if (rotated === "reused")
            yield* Effect.logWarning("oauth refresh token replayed: grant ended").pipe(
              Effect.annotateLogs({ client: client.name }),
            );
          return oauthError(400, "invalid_grant", "The refresh token is unknown, expired or used");
        }
        const role = yield* store.roleOf(rotated.owner_id);
        if (Option.isNone(role))
          return oauthError(400, "invalid_grant", "The grant's owner has no role");
        return tokenResponse(access, refresh, intersectScopes(rotated.scopes, role.value.scopes));
      }
      case null:
      default:
        return oauthError(
          400,
          "unsupported_grant_type",
          "grant_type must be authorization_code or refresh_token",
        );
    }
  });

  const revokeEndpoint = Effect.gen(function* () {
    const req = yield* request;
    const form = new URLSearchParams(yield* req.text);
    const who = yield* authenticate(form, req.headers["authorization"]);
    if (!who.client) return who.failure;
    const given = form.get("token");
    if (given) yield* store.revokeByToken(who.client.id, hashed(given));
    // RFC 7009: the same answer for a token that was unknown.
    return HttpServerResponse.empty({ status: 200, headers: NO_STORE });
  });

  return [
    // Open to anyone: an app has no credential yet, and proves itself by its client secret, the
    // code's PKCE verifier or the token it presents.
    resource("/.well-known/oauth-authorization-server", "oauth:use:public", { GET: metadata }),
    resource("/oauth/register", "oauth:use:public", { POST: guarded(register) }),
    resource("/oauth/token", "oauth:use:public", { POST: guarded(tokenEndpoint) }),
    resource("/oauth/revoke", "oauth:use:public", { POST: guarded(revokeEndpoint) }),

    // What the consent screen asks, and answers. The person's own session approves: the one
    // scope no app can hold, so an app can't approve itself.
    resource(
      "/api/oauth/authorization",
      { GET: "oauth:approve:self", POST: "oauth:approve:self" },
      {
        GET: Effect.gen(function* () {
          const req = yield* request;
          const checked = yield* checkAuthorization(
            new URL(req.originalUrl, "http://x").searchParams,
          );
          return json(checked.shown, 200, NO_STORE);
        }),
        POST: Effect.gen(function* () {
          const req = yield* request;
          const body = yield* readJson(req);
          // Refused rather than told beside the answer: what is ignored may be the limit.
          if (new URL(req.originalUrl, "http://x").search) return yield* bad("approvalQuery");
          const unknown = (yield* bodyProblems)[0]?.field;
          if (unknown !== undefined) return yield* bad("approvalField", unknown);
          const fields = readFields(body);
          const checked = yield* checkAuthorization(fields);
          const origin = yield* issuer;
          const state = fields.get("state") ?? undefined;
          if (fields.get("decision") !== "allow") {
            yield* Effect.logInfo("oauth approval denied").pipe(
              Effect.annotateLogs({ client: checked.client.name }),
            );
            return json(
              {
                redirect_to: redirectTo(
                  checked.redirectUri,
                  { error: "access_denied", error_description: "The person denied access", state },
                  origin,
                ),
              },
              200,
              NO_STORE,
            );
          }
          const userStore = yield* UserStore;
          const code = randomToken("padac_");
          const { scopes, caller, allowed_clients } = checked.shown;
          // Not from `fields`, which leaves out what isn't text: that would approve without a limit.
          const tag = (isObject(body) ? body["limit_tag"] : undefined) ?? null;
          const limit = tag === null ? null : Option.getOrUndefined(readLimit({ tag }));
          if (limit === undefined) return yield* bad("limitTag");
          const beyond = limit && limitRefusal(scopes);
          if (beyond) return yield* refuse("invalidAuthorization", 400, beyond);
          const author = chosenAuthor(fields, checked.shown.author);
          yield* store.createCode(
            hashed(code),
            {
              client_id: checked.client.id,
              redirect_uri: checked.redirectUri,
              challenge: checked.challenge,
              scopes,
              as_human: author === "human",
              owner_id: userStore.userId,
              author,
              caller,
              allowed_clients,
              limit,
            },
            CODE_TTL_MS,
          );
          yield* Effect.logInfo("oauth approval granted").pipe(
            Effect.annotateLogs({ client: checked.client.name }),
          );
          return json(
            { redirect_to: redirectTo(checked.redirectUri, { code, state }, origin) },
            200,
            NO_STORE,
          );
        }),
      },
    ),

    // What the remote MCP server asks to know whether a connector's token is live, since it holds
    // no store of its own: judged here by the bearer, so it is open like the rest of sign-in. Only
    // an access token answers: the server's own token never does.
    resource("/api/oauth/grant", "oauth:use:public", {
      GET: Effect.gen(function* () {
        const req = yield* request;
        const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers["authorization"] ?? "")?.[1];
        const grant = bearer ? yield* store.useAccessToken(hashed(bearer)) : Option.none();
        if (Option.isNone(grant)) return yield* refuse("unauthorized", 401);
        const role = yield* store.roleOf(grant.value.owner_id);
        if (Option.isNone(role)) return yield* refuse("unauthorized", 401);
        return json(
          { ...grant.value, scopes: intersectScopes(grant.value.scopes, role.value.scopes) },
          200,
          NO_STORE,
        );
      }),
    }),

    resource("/api/oauth/grants", "grants:manage:self", {
      GET: Effect.gen(function* () {
        const userStore = yield* UserStore;
        const role = yield* store.roleOf(userStore.userId);
        if (Option.isNone(role)) return yield* refuse("unauthorized", 401);
        const rows = yield* userStore.grants;
        return json(
          rows.map((row) => ({
            ...row,
            scopes: intersectScopes(row.scopes, role.value.scopes),
          })),
          200,
          NO_STORE,
        );
      }),
    }),

    resource("/api/oauth/grants/:id", "grants:manage:self", {
      DELETE: Effect.gen(function* () {
        const userStore = yield* UserStore;
        yield* userStore.revokeGrant(yield* routeId);
        return noContent;
      }),
    }),

    resource(
      "/api/oauth/redirects",
      { GET: "grants:manage:self", POST: "grants:manage:self" },
      {
        GET: Effect.gen(function* () {
          const userStore = yield* UserStore;
          const user = yield* userStore.redirects;
          return json(
            { env: [...redirects], user: [...user] } satisfies OAuthRedirects,
            200,
            NO_STORE,
          );
        }),
        POST: Effect.gen(function* () {
          const req = yield* request;
          const body = yield* readJson(req);
          const raw = isObject(body) ? body["redirect_uri"] : undefined;
          if (typeof raw !== "string" || !raw.trim() || raw.trim().length > 2048)
            return yield* refuse("invalidBody", 400, ruled("redirectEmpty"));
          const uri = raw.trim();
          const problem = redirectProblem(uri);
          if (problem !== undefined) return yield* refuse("invalidBody", 400, problem);
          const userStore = yield* UserStore;
          const { created, redirect } = yield* userStore.addRedirect(uri);
          return json(
            redirect,
            created ? 201 : 200,
            created
              ? { ...NO_STORE, location: `/api/oauth/redirects/${encodeURIComponent(redirect.id)}` }
              : NO_STORE,
          );
        }),
      },
    ),

    resource("/api/oauth/redirects/:id", "grants:manage:self", {
      DELETE: Effect.gen(function* () {
        const userStore = yield* UserStore;
        yield* userStore.removeRedirect(yield* routeId);
        return noContent;
      }),
    }),
  ] satisfies ReadonlyArray<HttpRouter.Route>;
};
