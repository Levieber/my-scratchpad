// The endpoints of files: sending one, reading it and listing them. What each is lives in the
// database, its bytes in the bucket; a read goes through both, so who may read is always asked here.
import { createHash } from "node:crypto";

import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import {
  answered,
  json,
  noContent,
  readBytes,
  refuse,
  routeId,
  searchParams,
} from "@/app/server/http";
import { CurrentCredential, missingScope, type Resource } from "@/app/server/resource";
import { Limit } from "@/app/storage/limit";
import { UserStore } from "@/app/storage/store";
import { BACKUPS_KEPT } from "@/modules/data/server/backups";
import { FILE_ENDINGS, type FileLimits, filePath, filesIn } from "@/modules/files/domain/files";
import { NOTE_ID } from "@/shared/domain/ids";
import { ruled } from "@/shared/domain/rules";
import { type Bucket, callBucket } from "@/shared/server/bucket";

import { fileKey } from "./file-key";
import { answerOf, checkedType, fileTooLarge, keepFile } from "./keep-file";
import { listFiles, uploadFile } from "./operations";
import { sendFile } from "./send-file";

export const fileRoutes = (resource: Resource, limits: FileLimits, bucket?: Bucket) => {
  const request = HttpServerRequest.HttpServerRequest;
  const tooLarge = () => fileTooLarge(limits);

  /** The name and id asked for, checked before any of the body is read. */
  const readTarget = Effect.gen(function* () {
    const params = searchParams(yield* request);
    const name = params.get("name") ?? "";
    const id = params.get("id") ?? (yield* (yield* UserStore).freeFileId);
    const type = yield* checkedType(name);
    if (!NOTE_ID.test(id)) return yield* refuse("invalidParam", 400, ruled("id"));
    return { id, name, type };
  });

  return [
    resource(
      "/api/files",
      { GET: "files:read:self", POST: "files:write:self" },
      {
        GET: Effect.gen(function* () {
          const store = yield* UserStore;
          const note = searchParams(yield* request).get("note");
          const mentioned = note === null ? undefined : filesIn((yield* store.get(note)).body);
          const files = yield* store.files;
          const untitled = missingScope(yield* CurrentCredential, "notes:read:self");
          return answered(listFiles, {
            enabled: bucket !== undefined,
            max_bytes: limits.maxBytes,
            quota_bytes: limits.quotaBytes,
            used_bytes: yield* store.fileBytesUsed,
            endings: FILE_ENDINGS,
            files: files
              .filter(({ id }) => !mentioned || mentioned.includes(id))
              .map((file) => ({
                ...answerOf(file),
                used_in: file.used_in.map((use) => (untitled ? { ...use, title: null } : use)),
              })),
            removed: (mentioned ? [] : yield* store.removedFiles).map((file) => ({
              ...answerOf(file),
              erase_at: new Date(Date.parse(file.removed_at) + BACKUPS_KEPT).toISOString(),
            })),
          });
        }),
        POST: Effect.gen(function* () {
          if (!bucket) return yield* refuse("filesDisabled", 503);
          const store = yield* UserStore;
          const req = yield* request;
          const target = yield* readTarget;
          if (Number(req.headers["content-length"]) > limits.maxBytes) return yield* tooLarge();
          const sent = yield* readBytes(req, tooLarge).pipe(
            Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.bytes(limits.maxBytes)),
          );
          if (!sent.byteLength) return yield* refuse("emptyFile", 400);
          const sha256 = createHash("sha256").update(sent).digest("hex");
          const { file, fresh } = yield* keepFile(
            store,
            bucket,
            { ...target, bytes: sent, sha256 },
            limits.quotaBytes,
          );
          return fresh
            ? answered(uploadFile, answerOf(file), { location: filePath(file.id) })
            : json(answerOf(file), 200, { "cache-control": "no-store" });
        }),
      },
    ),

    resource(
      "/api/files/:id",
      { GET: "files:read:self", DELETE: "trash:purge:self" },
      {
        GET: Effect.gen(function* () {
          const store = yield* UserStore;
          const file = yield* store.file(yield* routeId);
          // Its id never names other bytes, but a limited credential may stop reaching it.
          const lasts = (yield* Limit) ? "no-cache" : "max-age=31536000, immutable";
          return yield* sendFile(bucket, store.userId, file, `private, ${lasts}`);
        }),
        DELETE: Effect.gen(function* () {
          if (!bucket) return yield* refuse("filesDisabled", 503);
          const store = yield* UserStore;
          const id = yield* routeId;
          yield* store.deleteFile(id);
          // Nobody reaches it any more. What the bucket fails to delete now, the clean-up does.
          yield* callBucket(() => bucket.remove(fileKey(store.userId, id))).pipe(
            Effect.catchTag("BucketError", (e) =>
              Effect.logWarning("deleted file still in the bucket", e.cause),
            ),
          );
          return noContent;
        }).pipe(Effect.uninterruptible),
      },
    ),
  ];
};
