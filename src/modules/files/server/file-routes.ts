// The endpoints of files: sending one, reading it and listing them. What each is lives in the
// database, its bytes in the bucket; a read goes through both, so who may read is always asked here.
import { createHash } from "node:crypto";

import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { answered, json, readBytes, refuse, routeId, searchParams } from "@/app/server/http";
import type { Resource } from "@/app/server/resource";
import { UserStore } from "@/app/storage/store";
import {
  disposition,
  FILE_ENDINGS,
  type FileLimits,
  filePath,
  filesIn,
} from "@/modules/files/domain/files";
import { NOTE_ID, newId } from "@/shared/domain/ids";
import { ruled } from "@/shared/domain/rules";
import { type Bucket, BucketError, callBucket } from "@/shared/server/bucket";

import { fileKey } from "./file-key";
import { answerOf, bucketDown, checkedType, fileTooLarge, keepFile } from "./keep-file";
import { listFiles, uploadFile } from "./operations";

export const fileRoutes = (resource: Resource, limits: FileLimits, bucket?: Bucket) => {
  const request = HttpServerRequest.HttpServerRequest;
  const tooLarge = () => fileTooLarge(limits);

  /** The name and id asked for, checked before any of the body is read. */
  const readTarget = Effect.gen(function* () {
    const params = searchParams(yield* request);
    const name = params.get("name") ?? "";
    const id = params.get("id") ?? newId();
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
          return answered(listFiles, {
            enabled: bucket !== undefined,
            max_bytes: limits.maxBytes,
            quota_bytes: limits.quotaBytes,
            used_bytes: yield* store.fileBytesUsed,
            endings: FILE_ENDINGS,
            files: (mentioned ? files.filter(({ id }) => mentioned.includes(id)) : files).map(
              answerOf,
            ),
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

    resource("/api/files/:id", "files:read:self", {
      GET: Effect.gen(function* () {
        const store = yield* UserStore;
        const file = yield* store.file(yield* routeId);
        if (!bucket) return yield* refuse("filesDisabled", 503);
        const data = yield* callBucket(() => bucket.read(fileKey(store.userId, file.id))).pipe(
          Effect.flatMap((found) =>
            found
              ? Effect.succeed(found)
              : Effect.fail(new BucketError({ cause: "a stored file's bytes are missing" })),
          ),
          Effect.catchTag("BucketError", bucketDown),
        );
        return HttpServerResponse.uint8Array(data, {
          contentType: file.type,
          headers: {
            // Nothing that could run is opened as a page of this site, whatever its name says.
            "content-disposition": disposition(file.name, file.type),
            // Its id never names other bytes.
            "cache-control": "private, max-age=31536000, immutable",
          },
        });
      }),
    }),
  ];
};
