// Account exit (self-removal) and admin removal: immediate revocation of sessions, OAuth grants,
// and share links, early deletion of per-user backups, and 30-day soft-delete (or immediate purge).
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Option from "effect/Option";

import { type Bucket, deleteUserBackups } from "@/server/backups";
import { type Store, UserStore } from "@/server/storage/store";
import { outranks } from "@/shared/scopes";

import { noContent, readFlag, refuse, routeId, searchParams } from "./http";
import type { resourceWith } from "./resource";
import { withoutSessionCookie } from "./session";

const removeWithBackups = (
  store: Store["Service"],
  bucket: Bucket | undefined,
  targetId: string,
  purge: boolean,
) =>
  Effect.gen(function* () {
    yield* store.removeUser(targetId, { purge });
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
  bucket: Bucket | undefined,
) => {
  const request = HttpServerRequest.HttpServerRequest;

  return [
    // Uses `sessions:manage:self` so OAuth apps and agents (which never hold it) cannot delete an account.
    resource("/api/account", "sessions:manage:self", {
      DELETE: Effect.gen(function* () {
        const req = yield* request;
        const userStore = yield* UserStore;
        const purge = yield* readFlag(searchParams(req), "purge", false);
        yield* removeWithBackups(store, bucket, userStore.userId, purge);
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
          return yield* refuse(
            "forbidden",
            403,
            "Cannot remove a user with a role equal to or above your own",
          );
        const purge = yield* readFlag(searchParams(req), "purge", false);
        yield* removeWithBackups(store, bucket, targetId, purge);
        return noContent;
      }),
    }),
  ] satisfies ReadonlyArray<HttpRouter.Route>;
};
