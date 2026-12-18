// The reads that gave up (their retries used up) with nothing on screen to show for them. Kept
// apart from the query's own state: a query with no data goes back to pending on each new try, so
// `isError` alone would make the notice flicker on every poll.
import type { Query as Q, QueryClient } from "@tanstack/react-query";

import { ApiError, Offline, Unauthorized } from "@/web/lib/api-error";
import { Store } from "@/web/lib/store";

type Query = Q<unknown, unknown>;

const failed = new Map<string, Query>();

/** How many reads are failed now; the notice shows while it isn't zero. */
export const failedReads = new Store(0);

/** Whether the person has to be told: not offline, not a missing session, not a refusal of the request. */
export const tellsFailure = (e: unknown) =>
  !(e instanceof Offline || e instanceof Unauthorized) &&
  (!(e instanceof ApiError) || e.status >= 500);

const sync = () => failedReads.set(failed.size);

/** A read gave up: kept until a read of the same thing succeeds or nothing asks for it any more. */
export function readFailed(query: Query, e: unknown) {
  // A session that is gone ends every read: the sign-in screen is what says so.
  if (e instanceof Unauthorized) failed.clear();
  // What is on screen stays; the next poll tries again.
  else if (query.state.data === undefined && tellsFailure(e)) failed.set(query.queryHash, query);
  sync();
}

export function readSucceeded(query: Query) {
  if (failed.delete(query.queryHash)) sync();
}

/** Forgets what nothing shows any more, so a notice never outlives the screen that needed it. */
export function watchReads(client: QueryClient) {
  return client.getQueryCache().subscribe((event) => {
    const { type, query } = event;
    if (type === "removed" || (type === "observerRemoved" && query.getObserversCount() === 0))
      readSucceeded(query);
  });
}

/** Whether a retry is under way. */
export const retrying = new Store(false);

/** Asks again for everything that failed; settles when every one has been answered or has failed again. */
export async function retryReads() {
  retrying.set(true);
  try {
    await Promise.allSettled([...failed.values()].map((query) => query.fetch()));
  } finally {
    retrying.set(false);
  }
}
