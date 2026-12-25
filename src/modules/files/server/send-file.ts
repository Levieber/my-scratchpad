// Answering a file's bytes, once the route has settled that whoever asks may read them.
import * as Effect from "effect/Effect";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { refuse } from "@/app/server/http";
import { disposition } from "@/modules/files/domain/files";
import { type Bucket, BucketError, callBucket } from "@/shared/server/bucket";

import { fileKey } from "./file-key";
import { bucketDown } from "./keep-file";

export const sendFile = (
  bucket: Bucket | undefined,
  ownerId: string,
  { id, name, type }: { id: string; name: string; type: string },
  cacheControl: string,
) =>
  Effect.gen(function* () {
    if (!bucket) return yield* refuse("filesDisabled", 503);
    const data = yield* callBucket(() => bucket.read(fileKey(ownerId, id))).pipe(
      Effect.flatMap((found) =>
        found
          ? Effect.succeed(found)
          : Effect.fail(new BucketError({ cause: "a stored file's bytes are missing" })),
      ),
      Effect.catchTag("BucketError", bucketDown),
    );
    return HttpServerResponse.uint8Array(data, {
      contentType: type,
      headers: {
        // Nothing that could run is opened as a page of this site, whatever its name says.
        "content-disposition": disposition(name, type),
        "cache-control": cacheControl,
      },
    });
  });
