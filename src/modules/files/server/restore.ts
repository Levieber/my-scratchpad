// Bringing back the files an archive lists. It holds what each file is and not its bytes, which stay
// in the bucket when a database is lost; one whose bytes aren't there is told by name.
import * as Effect from "effect/Effect";

import type { UserStoreShape } from "@/app/storage/store";
import type { ArchiveFile, ImportFailure, ImportTally } from "@/modules/data/domain/archive";
import { fileTypeOf } from "@/modules/files/domain/files";
import { ERROR_MESSAGES, type ErrorCode } from "@/shared/domain/errors";
import { type Ruled, ruled } from "@/shared/domain/rules";
import { type Bucket, callBucket } from "@/shared/server/bucket";

import { fileKey, filesPrefix } from "./file-key";

const failure = (
  { id }: ArchiveFile,
  error: ErrorCode,
  said: Ruled | { message: string } = { message: ERROR_MESSAGES[error] },
): ImportFailure => ({ item: `file ${id}`, ...said, error, part: "file", id });

/** The size of each file in the bucket under this account; only its own are ever looked at. */
const sizesOf = (bucket: Bucket, userId: string) =>
  Effect.map(
    callBucket(() => bucket.list(filesPrefix(userId))),
    (objects) => new Map(objects.map(({ key, size }) => [key, size])),
  );

export const restoreFiles = (
  store: UserStoreShape,
  files: readonly ArchiveFile[],
  quotaBytes: number,
  bucket?: Bucket,
) =>
  Effect.gen(function* () {
    const here = new Set((yield* store.files).map(({ id }) => id));
    const missing = files.filter(({ id }) => !here.has(id));
    const tally: ImportTally = { created: 0, skipped: files.length - missing.length };
    const allFailed = (error: ErrorCode, rule: "filesOff" | "filesDown") => ({
      tally,
      failed: missing.map((file) => failure(file, error, ruled(rule, file.name))),
    });
    if (!missing.length) return { tally, failed: [] };
    if (!bucket) return allFailed("filesDisabled", "filesOff");
    const sizes = yield* Effect.catchTag(sizesOf(bucket, store.userId), "BucketError", (e) =>
      Effect.as(Effect.logError("file bucket unreachable", e.cause), undefined),
    );
    // The notes are worth importing without them, and importing again brings the files.
    if (!sizes) return allFailed("filesUnavailable", "filesDown");

    const failed: ImportFailure[] = [];
    for (const file of missing) {
      const bytes = sizes.get(fileKey(store.userId, file.id));
      if (bytes === undefined) {
        failed.push(failure(file, "fileNotFound", ruled("fileBytesMissing", file.name)));
        continue;
      }
      const { id, name, sha256, created_at } = file;
      const kept = {
        id,
        name,
        type: fileTypeOf(name)!,
        bytes,
        sha256,
        ...(created_at && { created_at }),
      };
      yield* store.reserveFile(kept, quotaBytes).pipe(
        Effect.andThen(store.finishFile(kept, quotaBytes)),
        Effect.match({
          onSuccess: () => void tally.created++,
          onFailure: (e) =>
            void failed.push(
              e._tag === "FileQuotaReached"
                ? failure(file, "fileQuotaReached", ruled("fileQuota", `${e.quota}`))
                : e._tag === "FileLeaving"
                  ? failure(file, "filesUnavailable", ruled("filesDown", file.name))
                  : failure(file, "fileExists"),
            ),
        }),
      );
    }
    return { tally, failed };
  });
