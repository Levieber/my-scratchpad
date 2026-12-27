// Which server a bucket belongs to. A second one on it, such as a rehearsal, would take the first
// one's files for strays and prune its backups. So a server keeps an id beside its database, marks
// its bucket with it, and changes nothing in a bucket marked by another.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import * as Data from "effect/Data";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

import { type Bucket, callBucket } from "./bucket";

/** Where the mark is, outside every prefix that a subject lists. */
export const OWNER_KEY = "server-id";

/** A server whose bucket was taken over stops changing it within this long. */
const CHECK_EVERY = 5 * 60 * 1000;

/** The bucket is another server's. */
export class BucketTaken extends Data.TaggedError("BucketTaken")<{ message: string }> {}

/**
 * Beside the database and not in it, so that a copy of the database is another server. Its name
 * doesn't start with the database's, or `cp pad.db*` would take it along.
 */
export const serverIdFile = (db: string) => join(dirname(db), `server-id.${basename(db)}`);

/** This server's id, made the first time it is asked for. */
export const serverId = (db: string) => {
  const path = serverIdFile(db);
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(path, `${crypto.randomUUID()}\n`, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const id = readFileSync(path, "utf8").trim();
  if (!id) throw new Error(`${path} is empty: delete it, and the server makes another`);
  return id;
};

type Owner = {
  /** What people call the bucket. */
  name: string;
  /** This server's id. */
  id: string;
  /** The server this one replaces: a mark with its id is replaced, and no other. */
  replaces?: string | undefined;
};

/** The id a bucket is marked with. A listing fails when the bucket does; a read may answer nothing. */
const markOf = async (bucket: Bucket) => {
  const marked = (await bucket.list(OWNER_KEY)).some(({ key }) => key === OWNER_KEY);
  if (!marked) return undefined;
  const mark = await bucket.read(OWNER_KEY);
  if (!mark) throw new Error("the bucket's mark could not be read");
  return new TextDecoder().decode(mark).trim();
};

const claim = async (bucket: Bucket, { name, id, replaces }: Owner) => {
  let mark = await markOf(bucket);
  if (mark === undefined || mark === replaces) {
    await bucket.write(OWNER_KEY, new TextEncoder().encode(id), "text/plain");
    // Of two servers that start at once, one finds the other's.
    mark = await markOf(bucket);
  }
  if (mark !== id)
    throw new BucketTaken({
      message: `The bucket "${name}" belongs to another server, so nothing in it was changed. To try things out, use another bucket or none. If this server replaces that one, stop that one and start this one with PAD_REPLACES_SERVER=${mark}`,
    });
};

/** The bucket, which refuses every change while it isn't this server's, and what makes it so. */
export const ownedBucket = (bucket: Bucket, owner: Owner) => {
  let checked: { at: number; claim: Promise<void> } | undefined;
  const claimed = () => {
    if (checked && Date.now() - checked.at < CHECK_EVERY) return checked.claim;
    const mine = { at: Date.now(), claim: claim(bucket, owner) };
    checked = mine;
    // Whatever went wrong, the next change asks again.
    mine.claim.catch(() => {
      if (checked === mine) checked = undefined;
    });
    return mine.claim;
  };
  return {
    claimed,
    bucket: {
      ...bucket,
      write: async (key, data, type) => {
        await claimed();
        await bucket.write(key, data, type);
      },
      remove: async (key) => {
        await claimed();
        await bucket.remove(key);
      },
    } satisfies Bucket,
  };
};

/**
 * Stops a server whose bucket is another's before it serves anything. One that doesn't answer isn't
 * another's: the server starts, and the first change asks again.
 */
export const claimBucket = (
  { claimed }: ReturnType<typeof ownedBucket>,
  wait: Duration.Input = "5 seconds",
) =>
  callBucket(claimed).pipe(
    Effect.timeout(wait),
    Effect.catch((error) =>
      "cause" in error && error.cause instanceof BucketTaken
        ? Effect.fail(error.cause)
        : Effect.logWarning(
            "could not check whose the bucket is: nothing in it changes until then",
          ),
    ),
  );
