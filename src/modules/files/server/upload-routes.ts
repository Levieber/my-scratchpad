// Sending a file in parts, so a connection that is cut costs one part and not the whole file. Every
// step may be repeated: the client asks what is missing and goes on from there. The parts wait in
// the bucket, where a deploy doesn't lose them, and no read shows the file before it is complete.
import { createHash } from "node:crypto";

import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import { answered, asked, json, noContent, readBytes, refuse, routeId } from "@/app/server/http";
import type { Resource } from "@/app/server/resource";
import { UserStore, type UserStoreShape } from "@/app/storage/store";
import {
  type FileLimits,
  filePath,
  PART_BYTES,
  partSize,
  partsOf,
} from "@/modules/files/domain/files";
import { ruled } from "@/shared/domain/rules";
import { type Bucket, callBucket } from "@/shared/server/bucket";

import { partKey } from "./file-key";
import { answerOf, bucketDown, checkedType, fileTooLarge, keepFile } from "./keep-file";
import { completeUpload, readUpload, sendPart, startUpload } from "./operations";

/** What a client is told of an upload: what is left to send. */
const stateOf = (store: UserStoreShape, id: string) =>
  Effect.map(store.upload(id), ({ name, bytes, part_bytes, missing }) => ({
    id,
    name,
    bytes,
    part_bytes,
    missing,
  }));

export const uploadRoutes = (resource: Resource, limits: FileLimits, bucket?: Bucket) => {
  const askedUpload = asked(startUpload);
  const enabled = bucket ? Effect.succeed(bucket) : Effect.fail(refuse("filesDisabled", 503));

  return [
    resource("/api/files/uploads", "files:write:self", {
      POST: Effect.gen(function* () {
        yield* enabled;
        const store = yield* UserStore;
        const wanted = yield* askedUpload;
        const type = yield* checkedType(wanted.name);
        if (wanted.bytes > limits.maxBytes) return yield* fileTooLarge(limits);
        const { stored } = yield* store.reserveFile(
          { ...wanted, type, part_bytes: PART_BYTES },
          limits.quotaBytes,
        );
        const { id, name, bytes } = wanted;
        // One that is here already has nothing to send: completing it answers the file.
        return answered(
          startUpload,
          stored
            ? { id, name, bytes, part_bytes: PART_BYTES, missing: [] }
            : yield* stateOf(store, id),
          { location: `/api/files/uploads/${id}` },
        );
      }),
    }),

    resource("/api/files/uploads/:id", "files:write:self", {
      GET: Effect.gen(function* () {
        const store = yield* UserStore;
        return answered(readUpload, yield* stateOf(store, yield* routeId));
      }),
      DELETE: Effect.gen(function* () {
        const store = yield* UserStore;
        // Its parts leave the bucket with the next clean-up (clean-up.ts).
        yield* store.dropUnstoredFile(yield* store.upload(yield* routeId));
        return noContent;
      }),
    }),

    resource("/api/files/uploads/:id/parts/:part", "files:write:self", {
      PUT: Effect.gen(function* () {
        const kept = yield* enabled;
        const store = yield* UserStore;
        const upload = yield* store.upload(yield* routeId);
        const { part: said = "" } = yield* HttpRouter.params;
        const part = /^\d+$/.test(said) ? Number(said) : Number.NaN;
        const size = partSize(upload.bytes, upload.part_bytes, part);
        if (size === undefined) return yield* refuse("invalidParam", 400, ruled("filePart"));
        const wrongSize = () => refuse("invalidBody", 400, ruled("filePartSize", `${size}`));
        const sent = yield* readBytes(yield* HttpServerRequest.HttpServerRequest, wrongSize).pipe(
          Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.bytes(size)),
        );
        if (sent.byteLength !== size) return yield* wrongSize();
        yield* callBucket(() =>
          kept.write(partKey(store.userId, upload.id, part), sent, "application/octet-stream"),
        ).pipe(Effect.catchTag("BucketError", bucketDown));
        yield* store.recordPart(upload.id, part);
        return answered(sendPart, yield* stateOf(store, upload.id));
      }),
    }),

    resource("/api/files/uploads/:id/complete", "files:write:self", {
      POST: Effect.gen(function* () {
        const kept = yield* enabled;
        const store = yield* UserStore;
        const id = yield* routeId;
        /** Completed already, by this client before its answer was lost, or meanwhile. */
        const already = Effect.map(store.file(id), (file) =>
          json(answerOf(file), 200, { "cache-control": "no-store" }),
        );
        const upload = yield* Effect.catchTag(store.upload(id), "UploadNotFound", (gone) =>
          Effect.as(
            Effect.catchTag(store.file(id), "FileNotFound", () => Effect.fail(gone)),
            undefined,
          ),
        );
        if (!upload) return yield* already;
        const { name, bytes, part_bytes, sha256, missing } = upload;
        if (missing.length) return yield* refuse("uploadIncomplete", 409);

        const whole = new Uint8Array(bytes);
        const parts = Array.from({ length: partsOf(bytes, part_bytes) }, (_, n) => n);
        const lost: number[] = [];
        for (const part of parts) {
          const data = yield* callBucket(() => kept.read(partKey(store.userId, id, part))).pipe(
            Effect.catchTag("BucketError", bucketDown),
          );
          if (data?.byteLength === partSize(bytes, part_bytes, part))
            whole.set(data!, part * part_bytes);
          else lost.push(part);
        }
        if (lost.length) {
          yield* store.forgetParts(id, lost);
          return yield* Effect.catchTag(already, "FileNotFound", () =>
            Effect.fail(refuse("uploadIncomplete", 409)),
          );
        }
        if (createHash("sha256").update(whole).digest("hex") !== sha256) {
          yield* store.forgetParts(id, parts);
          return yield* refuse("uploadDamaged", 409);
        }

        const type = yield* checkedType(name);
        const { file } = yield* keepFile(
          store,
          kept,
          { id, name, type, bytes: whole, sha256, inParts: true },
          limits.quotaBytes,
        );
        yield* Effect.forEach(parts, (part) =>
          callBucket(() => kept.remove(partKey(store.userId, id, part))),
        ).pipe(
          // The file is kept either way: the next clean-up takes what is left.
          Effect.catchTag("BucketError", (e) =>
            Effect.logWarning("deleting a file's parts deferred to the hourly job", e.cause),
          ),
        );
        return answered(completeUpload, answerOf(file), { location: filePath(id) });
      }),
    }),
  ];
};
