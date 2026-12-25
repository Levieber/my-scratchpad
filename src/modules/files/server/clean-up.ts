// Deleting files from the bucket (docs/storage.md): those nothing mentions, once no backup could
// bring them back, those of erased accounts, and strays, which the database doesn't know. After a
// lost database every file is a stray until a backup is imported, so they are given time for it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { Store } from "@/app/storage/store";
import type { Backup } from "@/modules/data/domain/backups";
import {
  BACKUPS_KEPT,
  filesInBackups,
  listBackups,
  ownerOfBackup,
} from "@/modules/data/server/backups";
import { type Bucket, type BucketError, callBucket } from "@/shared/server/bucket";

import { fileKey, FILES, filesPrefix, readFileKey, readPartKey, UPLOADS } from "./file-key";

/** Longer than any upload lasts: one under way when its account is erased may still arrive. */
const LAST_UPLOAD = 60 * 60 * 1000;

/** Deletes every file of the accounts erased for good. */
export const deleteErasedFiles = (store: Store["Service"], bucket: Bucket) =>
  Effect.gen(function* () {
    let deleted = 0;
    for (const { user_id, requested_at } of yield* store.pendingFileDeletions) {
      const started = yield* Clock.currentTimeMillis;
      for (const prefix of [filesPrefix(user_id), `${UPLOADS}${user_id}/`])
        for (const { key } of yield* callBucket(() => bucket.list(prefix))) {
          yield* callBucket(() => bucket.remove(key));
          deleted++;
        }
      if (started - Date.parse(requested_at) > LAST_UPLOAD) yield* store.clearFileDeletion(user_id);
    }
    if (deleted)
      yield* Effect.log("erased users' files deleted").pipe(Effect.annotateLogs({ deleted }));
  });

const settled = <E>(work: Effect.Effect<void, E>, whose: Record<string, string>) =>
  work.pipe(
    Effect.as(true),
    Effect.catchCause((cause) =>
      Effect.logError("cleaning up files failed", cause).pipe(
        Effect.annotateLogs(whose),
        Effect.as(false),
      ),
    ),
  );

/** Deletes the parts of files that have arrived whole or were given up. */
const deleteParts = (store: Store["Service"], bucket: Bucket) =>
  Effect.gen(function* () {
    const kept = yield* callBucket(() => bucket.list(UPLOADS));
    if (!kept.length) return;
    // Asked after the listing: an upload has its row before its first part.
    const underWay = new Set(
      (yield* store.uploadsUnderWay).map(({ user_id, id }) => `${user_id}/${id}`),
    );
    for (const { key } of kept) {
      const file = readPartKey(key);
      if (file && !underWay.has(`${file.user_id}/${file.id}`))
        yield* callBucket(() => bucket.remove(key));
    }
  });

/** Deletes the strays no backup lists once they have waited long enough; whether it went well. */
const deleteStrays = (
  store: Store["Service"],
  bucket: Bucket,
  listedIn: (userId: string, ids: readonly string[]) => Effect.Effect<Set<string>, BucketError>,
) =>
  Effect.gen(function* () {
    const kept = yield* callBucket(() => bucket.list(FILES));
    const due = yield* store.sweepStrays(kept.flatMap(({ key }) => readFileKey(key) ?? []));
    return yield* Effect.forEach(
      Map.groupBy(due, (stray) => stray.user_id),
      ([userId, strays]) =>
        settled(
          Effect.gen(function* () {
            const ids = strays.map(({ id }) => id);
            const listed = yield* listedIn(userId, ids);
            let deleted = 0;
            for (const id of ids) {
              // Imported or sent again meanwhile, it is a file like any other.
              if (listed.has(id) || !(yield* store.claimStray(userId, id))) continue;
              yield* callBucket(() => bucket.remove(fileKey(userId, id)));
              yield* store.forgetStray(userId, id);
              deleted++;
            }
            if (deleted)
              yield* Effect.log("stray files deleted").pipe(
                Effect.annotateLogs({ user: userId, deleted }),
              );
          }),
          { user: userId },
        ),
    );
  });

/**
 * Answers whether each step went well: every account, the erased ones, the parts of files, and each
 * account with strays.
 */
export const cleanUpFiles = (
  store: Store["Service"],
  bucket: Bucket,
  /** Without backups there is none to wait for. */
  backupBucket: Bucket | undefined,
) =>
  Effect.gen(function* () {
    const backups: readonly Backup[] = backupBucket ? yield* listBackups(backupBucket) : [];
    const now = yield* Clock.currentTimeMillis;
    const cleanUp = (userId: string) =>
      Effect.gen(function* () {
        // A backup taken after a file was hidden doesn't list it. The newest is kept at any age, so
        // the oldest one left says more than the time gone by.
        const oldest = backups.findLast((b) => ownerOfBackup(b) === userId);
        const kept = new Date(now - BACKUPS_KEPT).toISOString();
        const userStore = store.forUser(userId);
        const { removed, erase } = yield* userStore.sweepFiles(
          oldest && oldest.taken_at < kept ? oldest.taken_at : kept,
        );
        for (const id of erase) {
          yield* callBucket(() => bucket.remove(fileKey(userId, id)));
          yield* userStore.forgetFile(id);
        }
        if (removed || erase.length)
          yield* Effect.log("unused files cleaned up").pipe(
            Effect.annotateLogs({ user: userId, removed, deleted: erase.length }),
          );
      });
    const went = yield* Effect.forEach(yield* store.users, ({ id }) =>
      settled(cleanUp(id), { user: id }),
    );
    const listedIn = (userId: string, ids: readonly string[]) =>
      backupBucket
        ? filesInBackups(backupBucket, backups, userId, ids)
        : Effect.succeed(new Set<string>());
    const erased = yield* settled(deleteErasedFiles(store, bucket), {});
    const parts = yield* settled(deleteParts(store, bucket), {});
    return [...went, erased, parts, ...(yield* deleteStrays(store, bucket, listedIn))];
  });
