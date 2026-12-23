// Import of a JSON archive of notes (docs/export-format.md), on top of the public API.
import * as Effect from "effect/Effect";

import { ApiError, Client } from "./client";

/**
 * Sends a file made by `pad export` (an archive, or the bare array version 1 files are) to the
 * server, which reads it: this client doesn't judge a version, since the server may know newer
 * ones than this build.
 */
export const importFile = Effect.fnUntraced(function* (text: string) {
  const data: unknown = yield* Effect.try({
    try: () => JSON.parse(text),
    catch: () =>
      new ApiError({
        status: 400,
        message: "Not valid JSON. Import a file made by `pad export`.",
        code: "invalidJson",
      }),
  });
  const client = yield* Client;
  return yield* client.importArchive(data);
});
