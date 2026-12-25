// What becomes of a file once all its bytes are here, however they were sent: an image is converted,
// the bucket keeps it, and only then does its account have it.
import * as Effect from "effect/Effect";

import { refuse } from "@/app/server/http";
import type { UserStoreShape } from "@/app/storage/store";
import {
  FILE_ENDINGS,
  type FileLimits,
  filePath,
  fileTypeOf,
  isFileName,
  isImageType,
  namedAs,
} from "@/modules/files/domain/files";
import { ruled } from "@/shared/domain/rules";
import { type Bucket, type BucketError, callBucket } from "@/shared/server/bucket";

import { fileKey } from "./file-key";
import { type ConversionFailed, convertImage } from "./images/image-process";
import { type ImageRefused, MAX_PIXELS } from "./images/refusal";

// The bucket's own error is for the log; a client learns only that files can't be reached now.
export const bucketDown = (e: BucketError) =>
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

export const answerOf = <F extends { id: string }>(file: F) => ({
  ...file,
  url: filePath(file.id),
});

export const fileTooLarge = ({ maxBytes }: FileLimits) =>
  refuse("fileTooLarge", 413, ruled("fileTooLarge", String(maxBytes)));

/** The type a file is sent as, once its name is one it may have. */
export const checkedType = (name: string) =>
  Effect.gen(function* () {
    if (!isFileName(name)) return yield* refuse("invalidParam", 400, ruled("fileName"));
    const type = fileTypeOf(name);
    return type ?? (yield* refuse("fileTypeRefused", 415, ruled("fileType", ...FILE_ENDINGS)));
  });

type Sent = {
  id: string;
  name: string;
  type: string;
  bytes: Uint8Array;
  sha256: string;
  /** Its id and room were taken when its first part was announced. */
  inParts?: boolean;
};

/** `fresh` is false for a file the account had already. */
export const keepFile = (
  store: UserStoreShape,
  bucket: Bucket,
  { id, name: sentAs, type: sentType, bytes, sha256, inParts = false }: Sent,
  quotaBytes: number,
) =>
  Effect.gen(function* () {
    const { bytes: data, type } = isImageType(sentType)
      ? yield* convertImage(bytes).pipe(
          // Sending it again won't help, so an upload in parts ends here.
          Effect.tapError(() => (inParts ? store.dropUnstoredFile({ id, sha256 }) : Effect.void)),
          Effect.catch(badImage),
        )
      : { bytes, type: sentType };
    // The hash is of what was sent, so a repeated upload is known for one however it is kept.
    const wanted = { id, name: namedAs(sentAs, type), type, bytes: data.byteLength, sha256 };
    // To its end even if the client leaves, so no bytes are left in the bucket unaccounted for.
    return yield* Effect.uninterruptible(
      Effect.gen(function* () {
        if (!inParts) {
          const { file, stored } = yield* store.reserveFile(wanted, quotaBytes);
          if (stored) return { file, fresh: false };
        }
        yield* callBucket(() => bucket.write(fileKey(store.userId, id), data, type)).pipe(
          // The parts are still here, so completing it again is all there is to repeat.
          Effect.tapError(() => (inParts ? Effect.void : store.dropUnstoredFile(wanted))),
          Effect.catchTag("BucketError", bucketDown),
        );
        // The same upload, sent twice at once, failed the other time: the client asks again.
        if (!(yield* store.finishFile(wanted, quotaBytes)))
          return yield* refuse("filesUnavailable", 502);
        return { file: yield* store.file(id), fresh: true };
      }),
    );
  });
