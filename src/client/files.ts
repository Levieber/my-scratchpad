// Sending and reading a file through the client: in parts when it is large, and again when the
// connection fails (modules/files/domain/send.ts).
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

import {
  type Failure,
  isPassing,
  persistReading,
  sendFile,
  WAITS,
} from "@/modules/files/domain/send";

import { ApiError, Client } from "./client";

/** The waits between tries at moving a file, for a test to shorten. */
export const TransferWaits = Context.Reference("pad/Client/TransferWaits", {
  defaultValue: () => WAITS,
});

/** What a rejected promise of these was, when it came from the API. */
export const asApiError = (error: unknown) =>
  error instanceof ApiError ? error : new ApiError({ status: 0, message: String(error) });

/** The same, in `words` when it was the connection that failed. */
export const connectionLost = (error: ApiError, words: string) =>
  isPassing(error satisfies Failure)
    ? new ApiError({ status: 0, message: `Connection lost: ${words}` })
    : error;

export const upload = Effect.fnUntraced(function* (id: string, name: string, data: Blob) {
  const client = yield* Client;
  const waits = yield* TransferWaits;
  const run = Effect.runPromiseWith(yield* Effect.context());
  return yield* Effect.tryPromise({
    try: () =>
      sendFile(
        { id, name, data },
        {
          whole: async (_id, _name, all, within) =>
            run(client.uploadFile(id, name, await all.bytes(), within)),
          start: (asked, within) => run(client.startUpload(asked, within)),
          part: async (_id, part, piece, within) =>
            run(client.sendPart(id, part, await piece.bytes(), within)),
          complete: (_id, within) => run(client.completeUpload(id, within)),
          failureOf: asApiError,
        },
        waits,
      ),
    catch: asApiError,
  });
});

export const download = Effect.fnUntraced(function* (id: string) {
  const client = yield* Client;
  const waits = yield* TransferWaits;
  const run = Effect.runPromiseWith(yield* Effect.context());
  return yield* Effect.tryPromise({
    try: () => persistReading(asApiError, waits)((within) => run(client.readFile(id, within))),
    catch: asApiError,
  });
});
