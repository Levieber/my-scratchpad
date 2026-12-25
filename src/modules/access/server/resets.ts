// Password reset links: made for a lower-ranked account by someone who never sees the password, and
// opened by its person, who is signed out everywhere else and signed in here.
import * as Effect from "effect/Effect";
import type * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Option from "effect/Option";

import { answered, asked, linkSecret, noContent, refuse, routeId } from "@/app/server/http";
import type { resourceWith } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import { outranks } from "@/modules/access/domain/scopes";
import { isValidPassword } from "@/modules/access/domain/users";
import { resetPath } from "@/shared/domain/pages";
import { ruled } from "@/shared/domain/rules";

import { clientKey, hashOpaqueToken, hashPassword, mintOpaqueToken } from "./auth";
import { acceptReset, createReset, listResets, previewReset } from "./operations";
import { mintSession, withSessionCookie } from "./session";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

type Ranked = { id: string; role_position: number };

/**
 * Whether `actor` sees the account's link and may revoke it. One's own can only be one that the
 * server's command made, and with nobody above, nobody else could end it.
 */
const mayRevoke = (actor: Ranked, account: Ranked) =>
  account.id === actor.id || outranks(actor.role_position, account.role_position);

export const resetRoutes = (
  resource: ReturnType<typeof resourceWith>,
  store: Store["Service"],
  auth: boolean,
  publicUrl: string | undefined,
  trustCfProxy = false,
) => {
  const request = HttpServerRequest.HttpServerRequest;
  const newPassword = asked(acceptReset);

  return [
    resource("/api/password-resets", "users:reset:all", {
      GET: Effect.gen(function* () {
        const { userId } = yield* UserStore;
        const actor = yield* store.userSummary(userId);
        if (Option.isNone(actor)) return yield* refuse("unauthorized", 401);
        const open = yield* store.openResets;
        return answered(
          listResets,
          open.filter((reset) => mayRevoke(actor.value, { ...reset, id: reset.user_id })),
        );
      }),
    }),

    resource("/api/users/:id/password-reset", "users:reset:all", {
      POST: Effect.gen(function* () {
        const req = yield* request;
        const { userId } = yield* UserStore;
        const actor = yield* store.userSummary(userId);
        const target = yield* store.userSummary(yield* routeId);
        if (Option.isNone(actor)) return yield* refuse("unauthorized", 401);
        // Without a username there is nothing to sign in with, whatever the password.
        if (Option.isNone(target) || target.value.username === null)
          return yield* refuse("userNotFound", 404);
        if (!outranks(actor.value.role_position, target.value.role_position))
          return yield* refuse("forbidden", 403, ruled("roleOfReset"));
        const token = mintOpaqueToken();
        const expires_at = yield* store.createReset({
          user_id: target.value.id,
          token_hash: hashOpaqueToken(token),
          created_by: userId,
        });
        yield* Effect.log("password reset link created").pipe(
          Effect.annotateLogs({ user: target.value.id, by: userId }),
        );
        const origin = publicUrl ?? new URL(req.originalUrl).origin;
        const url = new URL(resetPath(token), origin).toString();
        return answered(createReset, { token, url, expires_at });
      }),
      DELETE: Effect.gen(function* () {
        const { userId } = yield* UserStore;
        const actor = yield* store.userSummary(userId);
        const target = yield* store.userSummary(yield* routeId);
        if (Option.isNone(actor)) return yield* refuse("unauthorized", 401);
        if (Option.isNone(target)) return yield* refuse("userNotFound", 404);
        if (!mayRevoke(actor.value, target.value))
          return yield* refuse("forbidden", 403, ruled("roleOfReset"));
        yield* store.revokeReset(target.value.id);
        yield* Effect.log("password reset link revoked").pipe(
          Effect.annotateLogs({ user: target.value.id, by: userId }),
        );
        return noContent;
      }),
    }),

    // Public preview & accept, with the link's secret in a header.
    resource("/api/password-resets/preview", "passwords:reset:public", {
      GET: Effect.gen(function* () {
        const found = yield* store.findReset(hashOpaqueToken(yield* linkSecret));
        if (Option.isNone(found)) return yield* refuse("resetNotFound", 404);
        const { username, expires_at, status } = found.value;
        return answered(previewReset, { username, expires_at, status });
      }),
    }),

    resource("/api/password-resets/accept", "passwords:reset:public", {
      POST: Effect.gen(function* () {
        const req = yield* request;
        const retryAfter = yield* store.rateLimitHit(
          [{ key: `reset:ip:${clientKey(req, trustCfProxy)}`, max: 15 }],
          FIFTEEN_MINUTES,
        );
        if (retryAfter !== undefined)
          return yield* refuse("tooManyRequests", 429, undefined, {
            "retry-after": String(retryAfter),
          });
        const { password } = yield* newPassword;
        if (!isValidPassword(password))
          return yield* refuse("invalidBody", 400, ruled("passwordLength"));
        const passwordHash = yield* Effect.promise(() => hashPassword(password));
        const { user_id, username, created_by } = yield* store.acceptReset(
          hashOpaqueToken(yield* linkSecret),
          passwordHash,
        );
        yield* Effect.log("password reset").pipe(
          Effect.annotateLogs({ user: user_id, by: created_by ?? "server" }),
        );
        // The wrong guesses that led here don't keep the new password out.
        yield* store.rateLimitReset(`login:user:${username}`);
        yield* store.rateLimitReset(`password:user:${user_id}`);
        if (!auth) return noContent;
        const value = mintSession();
        yield* store.createSession(
          hashOpaqueToken(value),
          (req.headers["user-agent"] ?? "").slice(0, 300),
          user_id,
          passwordHash,
        );
        return withSessionCookie(noContent, req, { value, owner: user_id }, publicUrl);
      }),
    }),
  ] satisfies ReadonlyArray<HttpRouter.Route>;
};
