// The reads that gave up (their retries used up), whether or not there is something on screen to
// show for them: with content, it is kept but may be stale, and the notice says so. Kept
// apart from the query's own state: a query with no data goes back to pending on each new try, so
// `isError` alone would make the notice flicker on every poll.
import type { Query as Q, QueryClient } from "@tanstack/react-query";

import {
  isRefusal,
  Offline,
  reportableId,
  TimedOut,
  Unauthorized,
} from "@/shared/ui/helpers/api-error";
import { Store } from "@/shared/ui/helpers/store";

type Query = Q<unknown, unknown>;

/** Each failed read, by its query, with what it first failed with. */
const failed = new Map<string, unknown>();
let client: QueryClient | undefined;

/**
 * How many times in a row the server has failed each read, and how. Kept here because the query
 * starts its own count again when a write that lands drops the read.
 */
const missed = new WeakMap<Query, { times: number; error: unknown }>();

/** What the server failed this read with, once it has `times` in a row. */
export const failedFor = (query: Query, times: number) => {
  const so = missed.get(query);
  return so && so.times >= times ? so.error : undefined;
};

/** Whether any read is failed now: what the notice follows. */
export const failedReads = new Store(false);

/** The hashes of the failed reads, for a place that shows only its own. */
export const failedHashes = new Store<ReadonlySet<string>>(new Set());

/** The failure the notice gives the id of: the first, so its words don't change at every poll. */
export const firstFailure = new Store<unknown>(undefined);

/** Whether the person has to be told: not offline, not a missing session, not a refusal of the request. */
const tellsFailure = (e: unknown) =>
  !(e instanceof Offline || e instanceof Unauthorized || isRefusal(e));

const sync = () => {
  failedReads.set(failed.size > 0);
  failedHashes.set(new Set(failed.keys()));
  firstFailure.set([...failed.values()].find((error) => reportableId(error)));
};

/** A read gave up: kept until a read of the same thing succeeds or nothing asks for it any more. */
export function readFailed(query: Query, e: unknown) {
  missed.delete(query);
  // A session that is gone ends every read: the sign-in screen is what says so. Otherwise what
  // is on screen stays, and the next poll tries again.
  if (e instanceof Unauthorized) failed.clear();
  // The server answered after all, as no is an answer, or the wait was the connection's.
  else if (
    isRefusal(e) ||
    (e instanceof Offline && failed.get(query.queryHash) instanceof TimedOut)
  )
    failed.delete(query.queryHash);
  else if (tellsFailure(e) && !reportableId(failed.get(query.queryHash)))
    failed.set(query.queryHash, e);
  sync();
}

export function forgetRead(query: Query) {
  missed.delete(query);
  if (failed.delete(query.queryHash)) sync();
}

const AGAIN_MS = 15_000;
let askedAt = -AGAIN_MS;

/**
 * A read answered, so the server is back: what has failed and isn't polled (a count, a menu's
 * list) is asked again, at most once in a while, so the notice goes without a reload and a read
 * that stays broken isn't hammered.
 */
export function readAnswered(query: Query) {
  forgetRead(query);
  // Not the device's clock: set back, it would stop the retries until it caught up.
  const now = performance.now();
  if (failed.size === 0 || retrying.get() || now - askedAt < AGAIN_MS) return;
  askedAt = now;
  // One still tried is asked by itself.
  void retryReads(true);
}

/**
 * Counts each try the server fails, and forgets what nothing shows any more, so a notice never
 * outlives the screen that needed it. A read with nothing to show is told at its first wait in
 * vain, though it is still tried: each try can wait as long again.
 */
export function watchReads(queryClient: QueryClient) {
  client = queryClient;
  return queryClient.getQueryCache().subscribe((event) => {
    const { type, query } = event;
    if (type === "updated" && event.action.type === "failed") {
      const { error } = event.action;
      const waits = query.getObserversCount() > 0 && query.state.data === undefined;
      if (waits && error instanceof TimedOut && !error.slept) readFailed(query, error);
      missed.set(query, { times: (missed.get(query)?.times ?? 0) + 1, error });
    }
    if (type === "removed" || (type === "observerRemoved" && query.getObserversCount() === 0))
      forgetRead(query);
  });
}

/** Whether a retry is under way. */
export const retrying = new Store(false);

/**
 * Asks again for everything that failed, or only what isn't being tried now (`idle`); settles when
 * every one has been answered or has failed again.
 */
export async function retryReads(idle = false) {
  if (retrying.get()) return;
  retrying.set(true);
  const predicate = ({ queryHash, state }: Pick<Query, "queryHash" | "state">) =>
    failed.has(queryHash) && !(idle && state.fetchStatus !== "idle");
  try {
    // A try under way may be waiting on a connection that is gone, and asking would only join it.
    await client?.cancelQueries({ predicate });
    // Through the client, which leaves out what nothing asks for now (a disabled or skipped query
    // has no function to call).
    await client?.refetchQueries({ predicate });
  } finally {
    retrying.set(false);
  }
}
