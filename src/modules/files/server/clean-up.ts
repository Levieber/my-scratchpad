// Deleting files from the bucket: those nothing mentions, once no backup could bring them back, and
// those of erased accounts. Only what the database says is to go. An object it doesn't know is left
// alone: after a lost database that is every file, until a backup is imported (docs/storage.md).
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { Store } from "@/app/storage/store";
import { BACKUPS_KEPT, listBackups, ownerOfBackup } from "@/modules/data/server/backups";
import { type Bucket, callBucket } from "@/shared/server/bucket";

import { fileKey, filesPrefix } from "./file-key";

/** Longer than any upload lasts: one under way when its account is erased may still arrive. */
const LAST_UPLOAD = 60 * 60 * 1000;

/** Deletes every file of the accounts erased for good. */
export const deleteErasedFiles = (store: Store["Service"], bucket: Bucket) =>
  Effect.gen(function* () {
    let deleted = 0;
    for (const { user_id, requested_at } of yield* store.pendingFileDeletions) {
      const started = yield* Clock.currentTimeMillis;
      for (const { key } of yield* callBucket(() => bucket.list(filesPrefix(user_id)))) {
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

/** Answers whether it went well, for each account and for the erased ones together. */
export const cleanUpFiles = (store: Store["Service"], bucket: Bucket) =>
  Effect.gen(function* () {
    const backups = yield* listBackups(bucket);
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
    return [...went, yield* settled(deleteErasedFiles(store, bucket), {})];
  });
