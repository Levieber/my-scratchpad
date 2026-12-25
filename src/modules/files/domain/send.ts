// Moving a file over a connection that may fail: what is worth asking again, how long to wait, and
// a large file in parts, so what has arrived isn't sent twice. Every client that sends one uses it.
import { PART_BYTES, partsOf } from "./files";
import type { NewUpload, StoredFile, Upload } from "./schemas";

/** A failed request: status 0 when nobody answered, or not in time. */
export type Failure = { status: number; code?: string | undefined };

/** It may go well if asked again: the connection, or something between, failed and not the request. */
export const isPassing = ({ status, code }: Failure) =>
  status === 0 || (status > 500 && code !== "filesDisabled");

/** How long to wait before each new try, in ms: enough for a phone to change networks. */
export const WAITS: readonly number[] = [1000, 2000, 4000, 8000];

/**
 * How long one request may take, in ms. It doubles with each failure, up to the most: a slow
 * connection gets the time it needs, and a dead one is noticed without waiting that long first.
 */
const FIRST_LIMIT = 30_000;
const MOST = 120_000;
/** Completing may convert a photo, and asked again meanwhile it converts it twice. */
const COMPLETE_LIMIT = 60_000;

/** Asks again what fails in passing. Only for what may be asked twice: each try gets its limit. */
export const persist = (failureOf: (error: unknown) => Failure, waits = WAITS) => {
  let limit = FIRST_LIMIT;
  return async <T>(ask: (withinMs: number) => Promise<T>, least = FIRST_LIMIT): Promise<T> => {
    for (let tries = 0; ; tries++) {
      const within = Math.max(limit, least);
      const began = performance.now();
      try {
        return await ask(within);
      } catch (error) {
        const wait = waits[tries];
        // Silent for all of the longest limit: another as long would only keep the person waiting.
        const silent = within === MOST && performance.now() - began >= MOST;
        if (wait === undefined || silent || !isPassing(failureOf(error))) throw error;
        limit = Math.min(within * 2, MOST);
        await new Promise((resolve) => {
          setTimeout(resolve, wait);
        });
      }
    }
  };
};

/**
 * For reading one: a server without its bytes answers as when the bucket is out of reach, and an
 * export shouldn't wait for each file that is lost.
 */
export const persistReading = (failureOf: (error: unknown) => Failure, waits = WAITS) =>
  persist((error) => {
    const failure = failureOf(error);
    return failure.code === "filesUnavailable" ? { ...failure, status: 400 } : failure;
  }, waits);

/** The requests that send a file, as each client makes them. */
export type Wire = {
  whole: (id: string, name: string, data: Blob, withinMs: number) => Promise<StoredFile>;
  start: (upload: typeof NewUpload.Type, withinMs: number) => Promise<Upload>;
  part: (id: string, part: number, data: Blob, withinMs: number) => Promise<Upload>;
  complete: (id: string, withinMs: number) => Promise<StoredFile>;
  failureOf: (error: unknown) => Failure;
};

/** The server lost parts or the upload since it last said what it had: it says so again. */
const STARTS_OVER = new Set(["uploadIncomplete", "uploadDamaged", "uploadNotFound"]);
const ROUNDS = 3;

const sha256Of = async (data: Blob) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", await data.arrayBuffer())).toHex();

/** Rejects with the last failure; sent again under the same id, it goes on from what arrived. */
export async function sendFile(
  { id, name, data }: { id: string; name: string; data: Blob },
  wire: Wire,
  waits = WAITS,
  /** Told how much has arrived, from 0 to 1, after each part. */
  onShare: (share: number) => void = () => {},
): Promise<StoredFile> {
  const persistently = persist(wire.failureOf, waits);
  // A page served without HTTPS has no `subtle`, so it can't say what the parts must make.
  if (data.size <= PART_BYTES || !globalThis.crypto.subtle)
    return persistently((within) => wire.whole(id, name, data, within));
  const upload = { id, name, bytes: data.size, sha256: await sha256Of(data) };
  for (let round = 1; ; round++) {
    try {
      const { missing, part_bytes } = await persistently((within) => wire.start(upload, within));
      const parts = partsOf(data.size, part_bytes);
      let left = missing.length;
      onShare(1 - left / parts);
      for (const part of missing) {
        const piece = data.slice(part * part_bytes, (part + 1) * part_bytes);
        await persistently((within) => wire.part(id, part, piece, within));
        onShare(1 - --left / parts);
      }
      return await persistently((within) => wire.complete(id, within), COMPLETE_LIMIT);
    } catch (error) {
      if (round === ROUNDS || !STARTS_OVER.has(wire.failureOf(error).code ?? "")) throw error;
    }
  }
}
