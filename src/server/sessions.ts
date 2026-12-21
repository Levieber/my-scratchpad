// Signing a browser in and out, first-run owner setup, and the sessions signed in.
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Option from "effect/Option";
import type * as Redacted from "effect/Redacted";

import type { SessionRow } from "@/server/storage/sessions";
import { type Store, UserStore } from "@/server/storage/store";
import { isObject } from "@/shared/layouts";
import { type Session, SESSION_DAYS } from "@/shared/sessions";
import {
  isValidPassword,
  isValidUsername,
  normalizeUsername,
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
} from "@/shared/users";

import { clientKey, dummyVerify, hashPassword, matchesSecret, verifyPassword } from "./auth";
import { json, noContent, readJson, refuse, routeId } from "./http";
import type { resourceWith } from "./resource";
import {
  hashSession,
  isBearer,
  mintSession,
  ownOrigin,
  sessionCookie,
  withoutSessionCookie,
  withSessionCookie,
} from "./session";

const expiresAt = (lastUsed: string) =>
  new Date(Date.parse(lastUsed) + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();

const describe = (row: SessionRow, currentId: string | undefined): Session => ({
  id: row.id,
  user_agent: row.user_agent,
  created_at: row.created_at,
  last_used_at: row.last_used_at,
  expires_at: expiresAt(row.last_used_at),
  current: row.id === currentId,
});

const NO_STORE = { "cache-control": "no-store" };

// Auth payloads are read before anyone is known, so they take no more than credentials need.
const MAX_AUTH_BODY = ByteSize.kibibytes(16);

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const readCredentials = (body: unknown) => {
  const rawUsername = isObject(body) ? body["username"] : undefined;
  const rawPassword = isObject(body) ? body["password"] : undefined;
  const rawName = isObject(body) ? body["name"] : undefined;
  if (typeof rawUsername !== "string" || typeof rawPassword !== "string")
    return { ok: false as const, message: "username and password must be strings" };
  const username = normalizeUsername(rawUsername);
  if (!isValidUsername(username))
    return {
      ok: false as const,
      message: `username must be ${USERNAME_MIN}-${USERNAME_MAX} characters using letters, digits, dots, underscores, or hyphens`,
    };
  if (!isValidPassword(rawPassword))
    return {
      ok: false as const,
      message: `password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters`,
    };
  const name =
    typeof rawName === "string" && rawName.trim().length > 0
      ? rawName.trim().slice(0, 64)
      : undefined;
  return { ok: true as const, username, password: rawPassword, ...(name && { name }) };
};

export const sessionRoutes = (
  resource: ReturnType<typeof resourceWith>,
  store: Store["Service"],
  token: Redacted.Redacted | undefined,
  publicUrl: string | undefined,
  setupToken?: Redacted.Redacted,
) => {
  const request = HttpServerRequest.HttpServerRequest;

  /** The session the request's cookie names, when it is live. */
  const current = Effect.gen(function* () {
    const value = sessionCookie(yield* request);
    if (!token || !value) return undefined;
    const found = yield* store.useSession(hashSession(value, token));
    return found._tag === "Some" ? found.value : undefined;
  });

  const sessionUserOf = (userId: string) =>
    Effect.gen(function* () {
      const summary = yield* store.userSummary(userId);
      const role = yield* store.roleOf(userId);
      if (Option.isNone(summary) || Option.isNone(role)) return undefined;
      return { ...summary.value, scopes: role.value.scopes };
    });

  return [
    resource("/api/auth/status", "auth:setup:public", {
      GET: Effect.map(store.needsSetup, (needs_setup) => json({ needs_setup }, 200, NO_STORE)),
    }),

    resource("/api/auth/setup", "auth:setup:public", {
      POST: Effect.gen(function* () {
        const req = yield* request;
        if (req.headers["origin"] !== undefined && !ownOrigin(req, publicUrl))
          return yield* refuse("forbidden", 403);
        const retryAfter = yield* store.rateLimitHit(
          `setup:ip:${clientKey(req)}`,
          10,
          FIFTEEN_MINUTES,
        );
        if (retryAfter !== undefined)
          return yield* refuse("tooManyRequests", 429, undefined, {
            "retry-after": String(retryAfter),
          });
        const body = yield* readJson(req).pipe(
          Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_AUTH_BODY),
        );
        if (!(yield* store.needsSetup)) return yield* refuse("setupClosed", 409);
        const givenSetup = isObject(body) ? body["setup_token"] : undefined;
        if (typeof givenSetup !== "string")
          return yield* refuse("invalidBody", 400, "setup_token must be a string");
        if (!setupToken || !matchesSecret(givenSetup, setupToken))
          return yield* refuse("unauthorized", 401);
        const creds = readCredentials(body);
        if (!creds.ok) return yield* refuse("invalidBody", 400, creds.message);
        const passwordHash = yield* Effect.promise(() => hashPassword(creds.password));
        const owner = yield* store.setupOwner({
          username: creds.username,
          passwordHash,
          ...(creds.name && { name: creds.name }),
        });
        const user = yield* sessionUserOf(owner.id);
        const response = json(user ?? owner, 201, { ...NO_STORE, location: "/api/session" });
        if (!token) return response;
        const value = mintSession();
        yield* store.createSession(
          hashSession(value, token),
          (req.headers["user-agent"] ?? "").slice(0, 300),
          owner.id,
        );
        return withSessionCookie(response, req, value, publicUrl);
      }),
    }),

    // Open to anyone: signing in proves who they are with username and password, and signing out
    // ends only the session whose cookie is sent.
    resource(
      "/api/session",
      {
        GET: "session:read:public",
        POST: "session:create:public",
        DELETE: "session:end:public",
      },
      {
        GET: Effect.gen(function* () {
          const req = yield* request;
          const sent = req.headers["authorization"];
          // Asked with the token, or of a server that has none: signed in to nothing. As on every
          // route, a request that sends Authorization is judged by it alone.
          if (!token || sent !== undefined)
            return yield* !token || isBearer(sent!, token)
              ? refuse("sessionNotFound", 404, "This request carries no session")
              : refuse("unauthorized", 401);
          const value = sessionCookie(req);
          const session = yield* current;
          // A refusal sets no cookie, here as on every route: one that arrives after a later
          // sign-in would take the new session's.
          if (!value || !session) return yield* refuse("unauthorized", 401);
          const user = yield* sessionUserOf(session.owner_id);
          if (!user) return yield* refuse("unauthorized", 401);
          const response = json(
            { expires_at: expiresAt(session.last_used_at), user },
            200,
            NO_STORE,
          );
          // Asking is a use too: the cookie's expiry moves with the session's.
          return session.touched ? withSessionCookie(response, req, value, publicUrl) : response;
        }),
        POST: Effect.gen(function* () {
          const req = yield* request;
          // Another site's page must not sign this browser in, to a server of its choosing.
          if (req.headers["origin"] !== undefined && !ownOrigin(req, publicUrl))
            return yield* refuse("forbidden", 403);
          const body = yield* readJson(req).pipe(
            Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_AUTH_BODY),
          );
          const rawUsername = isObject(body) ? body["username"] : undefined;
          const rawPassword = isObject(body) ? body["password"] : undefined;
          if (typeof rawUsername !== "string" || typeof rawPassword !== "string")
            return yield* refuse("invalidBody", 400, "username and password must be strings");
          const username = normalizeUsername(rawUsername);
          if (!username || !rawPassword)
            return yield* refuse("invalidBody", 400, "username and password are required");
          const ipKey = `login:ip:${clientKey(req)}`;
          const userKey = `login:user:${username}`;
          const retryAfter =
            (yield* store.rateLimitCheck(ipKey, 20)) ?? (yield* store.rateLimitCheck(userKey, 10));
          if (retryAfter !== undefined)
            return yield* refuse("tooManyRequests", 429, undefined, {
              "retry-after": String(retryAfter),
            });
          if (!token) return noContent;
          const found = yield* store.userByUsername(username);
          const user = Option.getOrUndefined(found);
          if (!user?.password_hash) {
            yield* Effect.promise(() => dummyVerify(rawPassword));
            yield* store.rateLimitFail(ipKey, 20, FIFTEEN_MINUTES);
            yield* store.rateLimitFail(userKey, 10, FIFTEEN_MINUTES);
            return yield* refuse("unauthorized", 401);
          }
          const valid = yield* Effect.promise(() =>
            verifyPassword(rawPassword, user.password_hash!),
          );
          if (!valid) {
            yield* store.rateLimitFail(ipKey, 20, FIFTEEN_MINUTES);
            yield* store.rateLimitFail(userKey, 10, FIFTEEN_MINUTES);
            return yield* refuse("unauthorized", 401);
          }
          yield* store.rateLimitReset(userKey);
          const value = mintSession();
          yield* store.createSession(
            hashSession(value, token),
            (req.headers["user-agent"] ?? "").slice(0, 300),
            user.id,
          );
          return withSessionCookie(noContent, req, value, publicUrl);
        }),
        DELETE: Effect.gen(function* () {
          const req = yield* request;
          const value = sessionCookie(req);
          if (value && !ownOrigin(req, publicUrl)) return yield* refuse("forbidden", 403);
          if (token && value) yield* store.endSession(hashSession(value, token));
          return withoutSessionCookie(noContent, req, publicUrl);
        }),
      },
    ),

    resource("/api/sessions", "sessions:manage:self", {
      GET: Effect.gen(function* () {
        const userStore = yield* UserStore;
        const id = (yield* current)?.id;
        const rows = token ? yield* userStore.sessions : [];
        return json(
          rows.map((row) => describe(row, id)),
          200,
          NO_STORE,
        );
      }),
    }),

    resource("/api/sessions/:id", "sessions:manage:self", {
      DELETE: Effect.gen(function* () {
        const userStore = yield* UserStore;
        const id = yield* routeId;
        yield* userStore.revokeSession(id);
        return noContent;
      }),
    }),
  ] satisfies ReadonlyArray<HttpRouter.Route>;
};
