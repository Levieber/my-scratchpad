// Converting an image outside the server's process: an image that crashes or stalls a decoder ends
// that process, and what it decodes leaves with it.
import { join } from "node:path";

import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";

import { COMPILED } from "@/shared/domain/build";

import type { StoredImage } from "./convert";
import { convertImageCommand, REFUSED } from "./image-command";
import { ImageRefused } from "./refusal";

/** Longer than the largest image takes: past it, the process is stuck. */
const TIMEOUT_MS = 60_000;

/** The process ended without an answer; `cause` is what it said, for the log. */
export class ConversionFailed extends Data.TaggedError("ConversionFailed")<{ cause: string }> {}

const command = COMPILED
  ? [process.execPath, convertImageCommand.name]
  : [process.execPath, join(import.meta.dir, "image-program.ts")];

const { SystemRoot } = process.env;

async function convert(bytes: Uint8Array, signal: AbortSignal): Promise<StoredImage> {
  const child = Bun.spawn(command, {
    // It needs none of the server's secrets, nor a `.env` in the folder the server runs in; on
    // Windows no program starts without SystemRoot.
    env: SystemRoot ? { SystemRoot } : {},
    cwd: "/",
    stdin: bytes,
    stdout: "pipe",
    stderr: "pipe",
    timeout: TIMEOUT_MS,
    // Whoever sent it left: the next image starts now, and two at once would take twice the memory.
    signal,
    killSignal: "SIGKILL",
  });
  const [out, said, code] = await Promise.all([
    new Response(child.stdout).bytes(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code === REFUSED) throw new ImageRefused(said === "pixels" ? "pixels" : "unreadable");
  const line = out.indexOf(10);
  if (code !== 0 || line < 0)
    throw new ConversionFailed({
      cause: `exit ${code ?? child.signalCode}: ${said.slice(0, 500)}`,
    });
  return { type: Buffer.from(out.subarray(0, line)).toString(), bytes: out.subarray(line + 1) };
}

/** One at a time: the largest image takes hundreds of megabytes while it is decoded. */
const alone = Semaphore.makeUnsafe(1).withPermits(1);

export const convertImage = (bytes: Uint8Array) =>
  alone(
    Effect.tryPromise({
      try: (signal) => convert(bytes, signal),
      catch: (error) =>
        error instanceof ImageRefused || error instanceof ConversionFailed
          ? error
          : new ConversionFailed({ cause: String(error) }),
    }),
  );
