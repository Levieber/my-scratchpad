// Export and import of an archive of notes with its files (docs/export-format.md), on top of the
// public API.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

import type { ExportArchive } from "@/modules/data/domain/archive";
import {
  Cut,
  type FileApi,
  importWithFiles,
  packArchive,
  unpackArchive,
} from "@/modules/data/domain/archive-files";
import { isPassing, persistReading, sendFile, WAITS, type Wire } from "@/modules/files/domain/send";
import { isErrorCode } from "@/shared/domain/errors";

import { ApiError, Client } from "./client";

const unreadable = (message: string) => new ApiError({ status: 400, message, code: "invalidJson" });

/** The waits between tries at moving a file, for a test to shorten. */
export const TransferWaits = Context.Reference("pad/Client/TransferWaits", {
  defaultValue: () => WAITS,
});

/** What a rejected promise of these was, when it came from the API. */
const asApiError = (error: unknown) =>
  error instanceof ApiError ? error : new ApiError({ status: 0, message: String(error) });

/** The same, saying how far it got when it was the connection that ended it. */
const cutAs = (words: (moved: string) => string) => (error: unknown) => {
  if (!(error instanceof Cut)) return asApiError(error);
  const cause = asApiError(error.cause);
  if (!isPassing(cause)) return cause;
  const moved = `${error.done} of ${error.total} ${error.total === 1 ? "file" : "files"}`;
  return new ApiError({ status: 0, message: `Connection lost: ${words(moved)}` });
};

/** Writes the archive and its files through `write`, piece by piece; answers the names left out. */
export const exportWithFiles = Effect.fnUntraced(function* (
  archive: ExportArchive,
  write: (piece: Blob) => Promise<unknown>,
) {
  const client = yield* Client;
  const run = Effect.runPromiseWith(yield* Effect.context());
  const waits = yield* TransferWaits;
  const leftOut: string[] = [];
  const read = ({ id }: { id: string }) =>
    run(
      Effect.tryPromise({
        try: () => persistReading(asApiError, waits)((within) => run(client.readFile(id, within))),
        catch: asApiError,
      }).pipe(
        Effect.map((bytes) => new Blob([bytes])),
        // Gone, or out of the server's reach: the rest is still worth having.
        Effect.catchIf(
          (e) => e.code === "fileNotFound" || e.code === "filesUnavailable",
          () => Effect.succeed(undefined),
        ),
      ),
    );
  yield* Effect.tryPromise({
    try: async () => {
      for await (const piece of packArchive(archive, read, ({ name }) => void leftOut.push(name)))
        await write(piece);
    },
    catch: cutAs((moved) => `${moved} read, and nothing saved. Run it again.`),
  });
  return leftOut;
});

/**
 * Sends a file made by `pad export` (an archive, alone or in a tar with its files, or the bare
 * array version 1 files are) to the server, which reads it: this client doesn't judge a version,
 * since the server may know newer ones than this build.
 */
export const importFile = Effect.fnUntraced(function* (input: string | Blob) {
  const file = typeof input === "string" ? new Blob([input]) : input;
  const unpacked = yield* Effect.tryPromise({
    try: () => unpackArchive(file),
    catch: () => unreadable("This .tar is damaged or incomplete: export it again."),
  });
  if (!unpacked) return yield* unreadable("This .tar wasn't made by `pad export`.");
  const archive: unknown = yield* Effect.tryPromise({
    try: async () => JSON.parse(await unpacked.json.text()),
    catch: () => unreadable("Not valid JSON. Import a file made by `pad export`."),
  });
  const client = yield* Client;
  const run = Effect.runPromiseWith(yield* Effect.context());
  const waits = yield* TransferWaits;
  const wire: Wire = {
    whole: async (id, name, data, within) =>
      run(client.uploadFile(id, name, await data.bytes(), within)),
    start: (upload, within) => run(client.startUpload(upload, within)),
    part: async (id, part, data, within) =>
      run(client.sendPart(id, part, await data.bytes(), within)),
    complete: (id, within) => run(client.completeUpload(id, within)),
    failureOf: asApiError,
  };
  const api: FileApi = {
    list: () =>
      run(
        Effect.catchIf(
          client.files(),
          (e) => e.status === 404,
          () => Effect.succeed(undefined),
        ),
      ),
    upload: (id, name, data) =>
      run(
        Effect.tryPromise({
          try: () => sendFile({ id, name, data }, wire, waits),
          catch: asApiError,
        }).pipe(
          Effect.catch((e) => {
            const { code, message, details } = e;
            return isErrorCode(code)
              ? Effect.succeed({ ...details, error: code, message })
              : Effect.fail(e);
          }),
        ),
      ),
  };
  return yield* Effect.tryPromise({
    try: () =>
      importWithFiles(archive, unpacked.files, api, (sent) => run(client.importArchive(sent))),
    catch: cutAs((moved) => `${moved} sent. Run it again to go on from there.`),
  });
});
