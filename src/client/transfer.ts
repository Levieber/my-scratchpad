// Export and import of an archive of notes with its files (docs/export-format.md), on top of the
// public API.
import * as Effect from "effect/Effect";

import type { ExportArchive } from "@/modules/data/domain/archive";
import {
  type FileApi,
  importWithFiles,
  packArchive,
  unpackArchive,
} from "@/modules/data/domain/archive-files";
import { isErrorCode } from "@/shared/domain/errors";

import { ApiError, Client } from "./client";

const unreadable = (message: string) => new ApiError({ status: 400, message, code: "invalidJson" });

/** What a rejected promise of these was, when it came from the API. */
const asApiError = (error: unknown) =>
  error instanceof ApiError ? error : new ApiError({ status: 0, message: String(error) });

/** Writes the archive and its files through `write`, piece by piece; answers the names left out. */
export const exportWithFiles = Effect.fnUntraced(function* (
  archive: ExportArchive,
  write: (piece: Blob) => Promise<unknown>,
) {
  const client = yield* Client;
  const run = Effect.runPromiseWith(yield* Effect.context());
  const leftOut: string[] = [];
  const read = ({ id }: { id: string }) =>
    run(
      client.readFile(id).pipe(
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
    catch: asApiError,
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
  const data: unknown = yield* Effect.tryPromise({
    try: async () => JSON.parse(await unpacked.json.text()),
    catch: () => unreadable("Not valid JSON. Import a file made by `pad export`."),
  });
  const client = yield* Client;
  const run = Effect.runPromiseWith(yield* Effect.context());
  const api: FileApi = {
    list: () =>
      run(
        Effect.catchIf(
          client.files(),
          (e) => e.status === 404,
          () => Effect.succeed(undefined),
        ),
      ),
    upload: (id, name, bytesOf) =>
      run(
        Effect.flatMap(
          Effect.promise(() => bytesOf.bytes()),
          (bytes) => client.uploadFile(id, name, bytes),
        ).pipe(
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
      importWithFiles(data, unpacked.files, api, (archive) => run(client.importArchive(archive))),
    catch: asApiError,
  });
});
