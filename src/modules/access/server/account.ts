// Account exit (self-removal) and admin removal: immediate revocation of sessions, OAuth grants,
// and share links, early deletion of per-user backups, and 30-day soft-delete (or immediate purge),
// during which an admin can restore the account.
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Option from "effect/Option";

import {
  answered,
  noContent,
  readFlag,
  readJson,
  refuse,
  routeId,
  searchParams,
} from "@/app/server/http";
import type { resourceWith } from "@/app/server/resource";
import { type Store, UserStore } from "@/app/storage/store";
import { outranks } from "@/modules/access/domain/scopes";
import { deleteUserBackups } from "@/modules/data/server/backups";
import { deleteErasedFiles } from "@/modules/files/server/clean-up";
import { isObject } from "@/modules/views/domain/layouts";
import { ruled } from "@/shared/domain/rules";
import type { Buckets } from "@/shared/server/bucket";

import { listRemovedUsers } from "./operations";
import { withoutSessionCookie } from "./session";
import { confirmPassword, MAX_AUTH_BODY } from "./sessions";

const removeWithBackups = (
  store: Store["Service"],
  { backups: bucket, files }: Buckets,
  targetId: string,
  purge: boolean,
) =>
  Effect.gen(function* () {
    yield* store.removeUser(targetId, { purge });
    if (files && purge)
      yield* Effect.catchTag(deleteErasedFiles(store, files), "BucketError", (e) =>
        Effect.logWarning("erased user file deletion deferred to the hourly job", e.cause).pipe(
          Effect.annotateLogs({ user: targetId }),
        ),
      );
    if (!bucket) {
      yield* store.clearBackupDeletion(targetId);
      return;
    }
    yield* deleteUserBackups(bucket, targetId).pipe(
      Effect.andThen(store.clearBackupDeletion(targetId)),
      Effect.catchTag("BucketError", (e) =>
        Effect.logWarning("departed user backup deletion deferred to backup loop", e.cause).pipe(
          Effect.annotateLogs({ user: targetId }),
        ),
      ),
    );
  });

export const accountRoutes = (
  resource: ReturnType<typeof resourceWith>,
  store: Store["Service"],
  publicUrl: string | undefined,
  buckets: Buckets,
) => {
  const request = HttpServerRequest.HttpServerRequest;

  return [
    // Uses `sessions:manage:self` so OAuth apps and agents (which never hold it) cannot delete an account.
    resource("/api/account", "sessions:manage:self", {
      DELETE: Effect.gen(function* () {
        const req = yield* request;
        const userStore = yield* UserStore;
        const purge = yield* readFlag(searchParams(req), "purge", false);
        const body = yield* readJson(req).pipe(
          Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_AUTH_BODY),
        );
        const given = isObject(body) ? body["current_password"] : undefined;
        if (typeof given !== "string")
          return yield* refuse("invalidBody", 400, ruled("notText", "current_password"));
        yield* confirmPassword(store, userStore.userId, given);
        yield* removeWithBackups(store, buckets, userStore.userId, purge);
        return withoutSessionCookie(noContent, req, publicUrl);
      }),
    }),

    resource("/api/users/:id", "users:remove:all", {
      DELETE: Effect.gen(function* () {
        const req = yield* request;
        const userStore = yield* UserStore;
        const actorRole = yield* store.roleOf(userStore.userId);
        if (Option.isNone(actorRole)) return yield* refuse("unauthorized", 401);
        const targetId = yield* routeId;
        const target = yield* store.getUser(targetId);
        if (Option.isNone(target) || target.value.deleted_at !== null)
          return yield* refuse("userNotFound", 404);
        const targetRole = yield* store.getRole(target.value.role_id);
        if (
          Option.isSome(targetRole) &&
          !outranks(actorRole.value.position, targetRole.value.position)
        )
          return yield* refuse("forbidden", 403, ruled("roleOfRemoved"));
        const purge = yield* readFlag(searchParams(req), "purge", false);
        yield* removeWithBackups(store, buckets, targetId, purge);
        return noContent;
      }),
    }),

    resource("/api/users/removed", "users:remove:all", {
      GET: Effect.map(store.removedUsers, (users) => answered(listRemovedUsers, users)),
    }),

    resource("/api/users/:id/restore", "users:remove:all", {
      POST: Effect.gen(function* () {
        const { userId } = yield* UserStore;
        const actorRole = yield* store.roleOf(userId);
        if (Option.isNone(actorRole)) return yield* refuse("unauthorized", 401);
        const targetId = yield* routeId;
        const target = (yield* store.removedUsers).find(({ id }) => id === targetId);
        if (!target) return yield* refuse("userNotFound", 404);
        if (!outranks(actorRole.value.position, target.role_position))
          return yield* refuse("forbidden", 403, ruled("roleOfRestored"));
        yield* store.restoreUser(targetId);
        return noContent;
      }),
    }),
  ] satisfies ReadonlyArray<HttpRouter.Route>;
};
