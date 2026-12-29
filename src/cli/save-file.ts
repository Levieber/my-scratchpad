// Saving a file on the person's disk, for every command that does.
import { randomUUID } from "node:crypto";
import { type FileHandle, mkdir, open, realpath, rename, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";

import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import { systemWords } from "@/cli/output";
import { usage } from "@/cli/root";
import type { ApiError } from "@/client/client";

type Write = (bytes: Uint8Array) => Promise<void>;

/** A write may take only a part of what it is given. */
const writerOf =
  (file: FileHandle): Write =>
  async (bytes) => {
    for (let at = 0; at < bytes.length;) at += (await file.write(bytes, at)).bytesWritten;
  };

/**
 * Where to write, and where to move it. Beside its place until whole, so that a disk that fills or
 * a Ctrl+C half way doesn't damage the file that was there. A link stays a link, and a file that
 * was private stays private. A device or a pipe (`/dev/null`) is written to as it is.
 */
const opened = async (path: string) => {
  const there = await stat(path).catch(() => undefined);
  if (there && !there.isFile()) return { file: await open(path, "w") };
  const place = there ? await realpath(path) : path;
  await mkdir(dirname(place), { recursive: true });
  const part = `${place}.${randomUUID()}.part`;
  // Never one that is there already: in a shared folder, it could be somebody's link to elsewhere.
  const file = await open(part, "wx", there?.mode);
  return { file, move: { part, place } };
};

/** Saves at `path`, making its folder, what `fill` writes; nothing is left there when it fails. */
export const saveFile = <A, R>(
  path: string,
  fill: (write: Write) => Effect.Effect<A, ApiError, R>,
): Effect.Effect<A, ApiError, R> => {
  const refused = (error: unknown) => usage(`Can't write ${path}: ${systemWords(error)}.`);
  const act = <B>(run: () => Promise<B>) => Effect.tryPromise({ try: run, catch: refused });
  return Effect.gen(function* () {
    const { file, move } = yield* act(() => opened(path));
    const write = writerOf(file);
    return yield* fill((bytes) => write(bytes).catch((e) => Promise.reject(refused(e)))).pipe(
      // Closed before it is moved or removed: Windows does neither to a file that is open. A disk
      // on a network may refuse the last bytes only here.
      Effect.tap(() => act(() => file.close())),
      Effect.tap(() => (move ? act(() => rename(move.part, move.place)) : Effect.void)),
      Effect.onExit((exit) =>
        Exit.isSuccess(exit)
          ? Effect.void
          : Effect.promise(async () => {
              await file.close().catch(() => undefined);
              if (move) await rm(move.part, { force: true });
            }),
      ),
    );
  });
};

/** Saves these bytes, or this text, at `path`. */
export const saveBytes = (path: string, data: string | Uint8Array) =>
  saveFile(path, (write) =>
    Effect.tryPromise({
      try: () => write(typeof data === "string" ? new TextEncoder().encode(data) : data),
      catch: (e) => e as ApiError,
    }),
  );
