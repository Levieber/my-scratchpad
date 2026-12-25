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
  fileTypeOf,
  isFileName,
  isImageType,
  namedAs,
} from "@/modules/files/domain/files";
import { NOTE_ID, newId } from "@/shared/domain/ids";
import { ruled } from "@/shared/domain/rules";
import { type Bucket, BucketError, callBucket } from "@/shared/server/bucket";

import { type ConversionFailed, convertImage } from "./images/image-process";
import { type ImageRefused, MAX_PIXELS } from "./images/refusal";
import { listFiles, uploadFile } from "./operations";

/** Under the account's own id, so nothing names another's file by the file's id alone. */
const fileKey = (userId: string, id: string) => `files/${userId}/${id}`;

// The bucket's own error is for the log; a client learns only that files can't be reached now.
const bucketDown = (e: BucketError) =>
  Effect.logError("file bucket unreachable", e.cause).pipe(
    Effect.andThen(Effect.fail(refuse("filesUnavailable", 502))),
  );

const badImage = (e: ImageRefused | ConversionFailed) =>
  "reason" in e
    ? Effect.fail(
        e.reason === "pixels"
          ? refuse("fileTooLarge", 413, ruled("imagePixels", String(MAX_PIXELS / 1_000_000)))
          : refuse("imageUnreadable", 400),
      )
    : Effect.logError("image conversion failed", e.cause).pipe(
        Effect.andThen(Effect.fail(refuse("imageUnreadable", 400))),
      );

const answerOf = <F extends { id: string }>(file: F) => ({ ...file, url: filePath(file.id) });

export const fileRoutes = (resource: Resource, limits: FileLimits, bucket?: Bucket) => {
  const request = HttpServerRequest.HttpServerRequest;
  const tooLarge = () =>
    refuse("fileTooLarge", 413, ruled("fileTooLarge", String(limits.maxBytes)));

  /** The name and id asked for, checked before any of the body is read. */
  const readTarget = Effect.gen(function* () {
    const params = searchParams(yield* request);
    const name = params.get("name") ?? "";
    if (!isFileName(name)) return yield* refuse("invalidParam", 400, ruled("fileName"));
    const id = params.get("id") ?? newId();
    if (!NOTE_ID.test(id)) return yield* refuse("invalidParam", 400, ruled("id"));
    const type = fileTypeOf(name);
    if (!type) return yield* refuse("fileTypeRefused", 415, ruled("fileType", ...FILE_ENDINGS));
    return { id, name, type };
  });

  return [
    resource(
      "/api/files",
      { GET: "files:read:self", POST: "files:write:self" },
      {
        GET: Effect.gen(function* () {
          const store = yield* UserStore;
          return answered(listFiles, {
            enabled: bucket !== undefined,
            max_bytes: limits.maxBytes,
            quota_bytes: limits.quotaBytes,
            used_bytes: yield* store.fileBytesUsed,
            endings: FILE_ENDINGS,
            files: (yield* store.files).map(answerOf),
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
          const { bytes: data, type } = isImageType(target.type)
            ? yield* Effect.catch(convertImage(sent), badImage)
            : { bytes: sent, type: target.type };
          const name = namedAs(target.name, type);
          // The hash is of what was sent, so a repeated upload is known for one however it is kept.
          const wanted = { id: target.id, name, type, bytes: data.byteLength, sha256 };

          // To its end even if the client leaves, so no bytes are left in the bucket unaccounted for.
          return yield* Effect.uninterruptible(
            Effect.gen(function* () {
              const { file, stored } = yield* store.reserveFile(wanted, limits.quotaBytes);
              if (stored) return json(answerOf(file), 200, { "cache-control": "no-store" });
              yield* callBucket(() =>
                bucket.write(fileKey(store.userId, file.id), data, file.type),
              ).pipe(
                Effect.tapError(() => store.dropUnstoredFile(wanted)),
                Effect.catchTag("BucketError", bucketDown),
              );
              // The same upload, sent twice at once, failed the other time: the client asks again.
              if (!(yield* store.finishFile(wanted))) return yield* refuse("filesUnavailable", 502);
              return answered(uploadFile, answerOf(file), { location: filePath(file.id) });
            }),
          );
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
            // Never opened as a page of this site, whatever is in it.
            "content-disposition": disposition(file.name, file.type),
            // Its id never names other bytes.
            "cache-control": "private, max-age=31536000, immutable",
          },
        });
      }),
    }),
  ];
};
