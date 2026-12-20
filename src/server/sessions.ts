// Signing a browser in and out, and the sessions signed in.
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import type * as Redacted from "effect/Redacted";

import type { SessionRow } from "@/server/storage/sessions";
import { type Store, UserStore } from "@/server/storage/store";
import { DEFAULT_OWNER_ID } from "@/server/storage/users";
import { isObject } from "@/shared/layouts";
import { type Session, SESSION_DAYS } from "@/shared/sessions";

import { json, noContent, readJson, refuse, routeId } from "./http";
import type { resourceWith } from "./resource";
import {
  hashSession,
  isBearer,
  isToken,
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

// Signing in is read before anyone is known, so it takes no more than a token needs.
const MAX_SIGN_IN = ByteSize.kibibytes(16);

export const sessionRoutes = (
  resource: ReturnType<typeof resourceWith>,
  store: Store["Service"],
  token: Redacted.Redacted | undefined,
  publicUrl: string | undefined,
) => {
  const request = HttpServerRequest.HttpServerRequest;

  /** The session the request's cookie names, when it is live. */
  const current = Effect.gen(function* () {
    const value = sessionCookie(yield* request);
    if (!token || !value) return undefined;
    const found = yield* store.useSession(hashSession(value, token));
    return found._tag === "Some" ? found.value : undefined;
  });

  return [
    // Open to anyone: signing in proves who they are by the token, and signing out ends only the
    // session whose cookie is sent. Each checks what the shared access check would.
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
          const response = json({ expires_at: expiresAt(session.last_used_at) }, 200, NO_STORE);
          // Asking is a use too: the cookie's expiry moves with the session's.
          return session.touched ? withSessionCookie(response, req, value, publicUrl) : response;
        }),
        POST: Effect.gen(function* () {
          const req = yield* request;
          // Another site's page must not sign this browser in, to a server of its choosing.
          if (req.headers["origin"] !== undefined && !ownOrigin(req, publicUrl))
            return yield* refuse("forbidden", 403);
          const body = yield* readJson(req).pipe(
            Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_SIGN_IN),
          );
          const given = isObject(body) ? body["token"] : undefined;
          if (typeof given !== "string")
            return yield* refuse("invalidBody", 400, "token must be a string");
          if (!token) return noContent;
          if (!isToken(given, token)) return yield* refuse("unauthorized", 401);
          const value = mintSession();
          yield* store.createSession(
            hashSession(value, token),
            (req.headers["user-agent"] ?? "").slice(0, 300),
            DEFAULT_OWNER_ID,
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
