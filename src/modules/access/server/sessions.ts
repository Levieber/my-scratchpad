// Signing a browser in and out, first-run owner setup, and the sessions signed in.
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Option from "effect/Option";
import type * as Redacted from "effect/Redacted";

import {
  json,
  noContent,
  readDocsLang,
  readJson,
  refuse,
  routeId,
  searchParams,
} from "@/app/server/http";
import type { resourceWith } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import { type Session, SESSION_DAYS } from "@/modules/access/domain/sessions";
import { isValidPassword, isValidUsername, normalizeUsername } from "@/modules/access/domain/users";
import type { SessionRow } from "@/modules/access/storage/sessions";
import { starterNotes } from "@/modules/docs/server/starter/notes";
import { isObject } from "@/modules/views/domain/layouts";
import { ruled } from "@/shared/domain/rules";

import {
  clientKey,
  dummyVerify,
  hashOpaqueToken,
  hashPassword,
  matchesSecret,
  verifyPassword,
} from "./auth";
import { mintSession, sessionCookie, withoutSessionCookie, withSessionCookie } from "./session";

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
export const MAX_AUTH_BODY = ByteSize.kibibytes(16);

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const readCredentials = (body: unknown) => {
  const rawUsername = isObject(body) ? body["username"] : undefined;
  const rawPassword = isObject(body) ? body["password"] : undefined;
  const rawName = isObject(body) ? body["name"] : undefined;
  if (typeof rawUsername !== "string" || typeof rawPassword !== "string")
    return { ok: false as const, said: ruled("credentialsType") };
  const username = normalizeUsername(rawUsername);
  if (!isValidUsername(username)) return { ok: false as const, said: ruled("usernameFormat") };
  if (!isValidPassword(rawPassword)) return { ok: false as const, said: ruled("passwordLength") };
  const name =
    typeof rawName === "string" && rawName.trim().length > 0
      ? rawName.trim().slice(0, 64)
      : undefined;
  return { ok: true as const, username, password: rawPassword, ...(name && { name }) };
};

// Not a 401, which tells a client that its own sign-in ended.
const wrongPassword = refuse("forbidden", 403, ruled("wrongPassword"));

/**
 * The signed-in person's password as hashed, once `given` is found to be it: what is asked before a
 * step that a browser left open or a leaked token must not take. Every such step counts wrong
 * guesses together.
 */
export const confirmPassword = (store: Store["Service"], userId: string, given: string) =>
  Effect.gen(function* () {
    const attempts = `password:user:${userId}`;
    const retryAfter = yield* store.rateLimitHit([{ key: attempts, max: 10 }], FIFTEEN_MINUTES);
    if (retryAfter !== undefined)
      return yield* refuse("tooManyRequests", 429, undefined, {
        "retry-after": String(retryAfter),
      });
    const stored = Effect.map(
      store.getUser(userId),
      (user) => Option.getOrUndefined(user)?.password_hash,
    );
    const hash = yield* stored;
    const right = hash && (yield* Effect.promise(() => verifyPassword(given, hash)));
    // Read again: checking takes long enough for another change to land meanwhile.
    if (!right || (yield* stored) !== hash) return yield* wrongPassword;
    yield* store.rateLimitReset(attempts);
    return hash;
  });

export const sessionRoutes = (
  resource: ReturnType<typeof resourceWith>,
  store: Store["Service"],
  auth: boolean,
  publicUrl: string | undefined,
  setupToken?: Redacted.Redacted,
  trustCfProxy = false,
) => {
  const request = HttpServerRequest.HttpServerRequest;

  /** The session the request's cookie names, when it is live. */
  const current = Effect.gen(function* () {
    const value = sessionCookie(yield* request);
    if (!auth || !value) return undefined;
    const found = yield* store.useSession(hashOpaqueToken(value));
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
        const retryAfter = yield* store.rateLimitHit(
          [{ key: `setup:ip:${clientKey(req, trustCfProxy)}`, max: 10 }],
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
          return yield* refuse("invalidBody", 400, ruled("setupTokenType"));
        if (!setupToken || !matchesSecret(givenSetup, setupToken))
          return yield* refuse("unauthorized", 401);
        const creds = readCredentials(body);
        if (!creds.ok) return yield* refuse("invalidBody", 400, creds.said);
        const starter = starterNotes(yield* readDocsLang(searchParams(req)));
        const passwordHash = yield* Effect.promise(() => hashPassword(creds.password));
        const owner = yield* store.setupOwner(
          { username: creds.username, passwordHash, ...(creds.name && { name: creds.name }) },
          starter,
        );
        const user = yield* sessionUserOf(owner.id);
        const response = json(user ?? owner, 201, { ...NO_STORE, location: "/api/session" });
        if (!auth) return response;
        const value = mintSession();
        yield* store.createSession(
          hashOpaqueToken(value),
          (req.headers["user-agent"] ?? "").slice(0, 300),
          owner.id,
          passwordHash,
        );
        return withSessionCookie(response, req, { value, owner: owner.id }, publicUrl);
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
          // Asked with a bearer token, or of a server without auth: signed in to no session.
          if (!auth || sent !== undefined)
            return yield* !auth
              ? refuse("sessionNotFound", 404, ruled("noSession"))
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
          return session.touched
            ? withSessionCookie(response, req, { value, owner: session.owner_id }, publicUrl)
            : response;
        }),
        POST: Effect.gen(function* () {
          const req = yield* request;
          const body = yield* readJson(req).pipe(
            Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_AUTH_BODY),
          );
          const rawUsername = isObject(body) ? body["username"] : undefined;
          const rawPassword = isObject(body) ? body["password"] : undefined;
          if (typeof rawUsername !== "string" || typeof rawPassword !== "string")
            return yield* refuse("invalidBody", 400, ruled("credentialsType"));
          const username = normalizeUsername(rawUsername);
          if (!username || !rawPassword)
            return yield* refuse("invalidBody", 400, ruled("credentialsRequired"));
          if (!auth) return noContent;
          const ipKey = `login:ip:${clientKey(req, trustCfProxy)}`;
          const userKey = `login:user:${username}`;
          const retryAfter = yield* store.rateLimitHit(
            [
              { key: ipKey, max: 20 },
              { key: userKey, max: 10 },
            ],
            FIFTEEN_MINUTES,
          );
          if (retryAfter !== undefined)
            return yield* refuse("tooManyRequests", 429, undefined, {
              "retry-after": String(retryAfter),
            });
          const found = yield* store.userByUsername(username);
          const user = Option.getOrUndefined(found);
          if (!user?.password_hash) {
            yield* Effect.promise(() => dummyVerify(rawPassword));
            return yield* refuse("unauthorized", 401);
          }
          const checked = user.password_hash;
          const valid = yield* Effect.promise(() => verifyPassword(rawPassword, checked));
          if (!valid) return yield* refuse("unauthorized", 401);
          const value = mintSession();
          const opened = yield* store.createSession(
            hashOpaqueToken(value),
            (req.headers["user-agent"] ?? "").slice(0, 300),
            user.id,
            checked,
          );
          if (!opened) return yield* refuse("unauthorized", 401);
          yield* store.rateLimitRefund(ipKey);
          yield* store.rateLimitReset(userKey);
          return withSessionCookie(noContent, req, { value, owner: user.id }, publicUrl);
        }),
        DELETE: Effect.gen(function* () {
          const req = yield* request;
          const value = sessionCookie(req);
          if (auth && value) yield* store.endSession(hashOpaqueToken(value));
          return withoutSessionCookie(noContent, req, publicUrl);
        }),
      },
    ),

    resource("/api/account/password", "sessions:manage:self", {
      PUT: Effect.gen(function* () {
        const { userId } = yield* UserStore;
        const body = yield* readJson(yield* request).pipe(
          Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_AUTH_BODY),
        );
        const given = isObject(body) ? body["current_password"] : undefined;
        const next = isObject(body) ? body["new_password"] : undefined;
        if (typeof given !== "string" || typeof next !== "string")
          return yield* refuse("invalidBody", 400, ruled("passwordsType"));
        if (!isValidPassword(next))
          return yield* refuse("invalidBody", 400, ruled("passwordLength"));
        const from = yield* confirmPassword(store, userId, given);
        const to = yield* Effect.promise(() => hashPassword(next));
        const keep = (yield* current)?.id;
        const changed = yield* store.changePassword({ userId, from, to, ...(keep && { keep }) });
        if (!changed) return yield* wrongPassword;
        return noContent;
      }),
    }),

    resource("/api/sessions", "sessions:manage:self", {
      GET: Effect.gen(function* () {
        const userStore = yield* UserStore;
        const id = (yield* current)?.id;
        const rows = auth ? yield* userStore.sessions : [];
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
