// Keeping a browser sign-in alive from the file `pad login` wrote. A refresh token works once, so
// two processes (a shell's `pad` and an MCP server, say) must not both spend it: the server would
// take the second for a replay and end the sign-in. One refreshes at a time, under a lock file, and
// the other, finding new tokens on disk when it gets the lock, uses those.
import { closeSync, openSync, rmSync, statSync } from "node:fs";

import * as Effect from "effect/Effect";

import { readClientFile, writeClientFile } from "@/config/client";
import type { StoredOAuth } from "@/modules/access/domain/oauth";

import { renewHeld } from "./oauth";

// A lock older than this was left by a process that died holding it: every request a refresh makes
// gives up after 10 s (client/oauth.ts), so a live holder is done well before.
const STALE_MS = 60_000;
const WAIT_MS = 15_000;

const sleep = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

const withLock = async <A>(path: string, run: () => Promise<A>): Promise<A> => {
  const lock = `${path}.lock`;
  const giveUp = Date.now() + WAIT_MS;
  for (;;) {
    try {
      closeSync(openSync(lock, "wx", 0o600));
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const seen = statSync(lock);
        // Removed only if it is still the very file that was seen to be stale: a lock taken
        // since is another file, and is left alone.
        if (Date.now() - seen.mtimeMs > STALE_MS && statSync(lock).ino === seen.ino)
          rmSync(lock, { force: true });
      } catch {
        // Released between the two calls: try to take it again.
      }
      if (Date.now() > giveUp)
        throw new Error("Another pad is refreshing the sign-in", { cause: error });
      await sleep(50);
    }
  }
  try {
    return await run();
  } finally {
    rmSync(lock, { force: true });
  }
};

/** `renewHeld` over the file `pad login` wrote, under a lock file beside it. */
export const renewSignIn = (
  path: string,
  url: string,
  held: string,
): Promise<StoredOAuth | undefined> =>
  renewHeld(
    {
      withLock: (run) => withLock(path, run),
      read: async () => (await Effect.runPromise(readClientFile(path))).oauth,
      write: async (oauth) =>
        writeClientFile(path, { ...(await Effect.runPromise(readClientFile(path))), oauth }),
    },
    url,
    held,
  );
