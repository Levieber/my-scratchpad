// Keeping a browser sign-in alive from the file `pad login` wrote. A refresh token works once, so
// two processes (a shell's `pad` and an MCP server, say) must not both spend it: the server would
// take the second for a replay and end the sign-in. One refreshes at a time, under a lock file, and
// the other, finding new tokens on disk when it gets the lock, uses those.
import { closeSync, openSync, rmSync, statSync } from "node:fs";

import * as Effect from "effect/Effect";

import { readClientFile, writeClientFile } from "@/config/client";
import type { StoredOAuth } from "@/shared/oauth";

import { isEnded, refreshTokens } from "./oauth";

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

/**
 * New tokens for the sign-in whose refresh token is `held`: the ones another process already made
 * if it got there first and they still last, else a refresh, written to the file. `undefined` when
 * there is no sign-in to keep (logged out, or the server ended it): the person has to `pad login`
 * again. A refresh that failed for another reason (no network, a server error) throws: the sign-in
 * may be fine, and saying otherwise would send the person to make a new one.
 */
export const renewSignIn = (
  path: string,
  url: string,
  held: string,
): Promise<StoredOAuth | undefined> =>
  withLock(path, async () => {
    const file = await Effect.runPromise(readClientFile(path));
    const onDisk = file.oauth;
    if (!onDisk) return undefined;
    // Another process may have renewed it hours ago: what it left has then ended as well.
    if (onDisk.refresh_token !== held && onDisk.expires_at > Date.now()) return onDisk;
    try {
      const next = await refreshTokens(url, onDisk);
      writeClientFile(path, { ...file, oauth: next });
      return next;
    } catch (error) {
      if (isEnded(error)) return undefined;
      throw error;
    }
  });
