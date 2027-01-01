// Reads that writes cross: what to do with one under way when a write lands (`settle` in queries.ts).
import type { QueryClient } from "@tanstack/react-query";

import type { Outcome } from "@/modules/offline/ui/helpers/sync";

/** Reads that a write has dropped once since the server last answered them. */
const dropped = new WeakSet<object>();
/** The writes that landed during each read let finish: what it brings may be from before them. */
const late = new WeakMap<object, Outcome[]>();

/** Whether a read is let finish though writes landed meanwhile. */
const isLate = (query: object) => late.has(query);

/** A write landed during a read that is to be dropped only once: whether to let it finish. */
function finishesLate(query: object, outcome: Outcome) {
  if (dropped.has(query)) late.set(query, [...(late.get(query) ?? []), outcome]);
  dropped.add(query);
  return late.has(query);
}

/**
 * Forgets the writes from before each try: one asked again, as its try failed or something else
 * dropped it, is from after them.
 */
export const watchLate = (client: QueryClient) =>
  client.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || !late.has(event.query)) return;
    if (event.action.type === "fetch" || event.action.type === "failed") late.set(event.query, []);
  });

/** Forgets a read that ended, and gives the writes that landed during it, if it was let finish. */
export function endRead(query: object): readonly Outcome[] | undefined {
  const landed = late.get(query);
  dropped.delete(query);
  late.delete(query);
  return landed;
}

/** Asks for a read again once it is over: until then, asking would only join it. */
export const askAgain = (client: QueryClient, query: object) =>
  void setTimeout(() => void client.invalidateQueries({ predicate: (each) => each === query }));

/** Whether a key is that of one note (`keys.note` in queries.ts). */
const isOne = ([, , kind]: readonly unknown[]) => kind === "one";

/**
 * Drops the reads under way, which wait for the run's end, as a run can send many edits. One with
 * nothing to show yet is asked again at once, and the next time it is let finish and asked again
 * after: dropped by every save, it would never be answered, nor told as failed. So is a read of one
 * note, which the breadcrumbs wait for, unless the write is of that note: its answer takes its place.
 */
export async function dropReads(
  client: QueryClient,
  queryKey: readonly unknown[],
  outcome: Outcome,
) {
  const ids = new Set<unknown>([outcome.sent.id, outcome.note?.id]);
  const again = new Set<object>();
  const drop = new Set<object>();
  for (const query of client.getQueryCache().findAll({ queryKey, fetchStatus: "fetching" })) {
    const empty = query.isActive() && query.state.data === undefined;
    const once = isOne(query.queryKey) ? !ids.has(query.queryKey[3]) : empty;
    if (once && finishesLate(query, outcome)) continue;
    if (isLate(query)) endRead(query);
    drop.add(query);
    if (once && empty) again.add(query);
  }
  await client.cancelQueries({ predicate: (query) => drop.has(query) }, { revert: false });
  await client.refetchQueries({ predicate: (query) => again.has(query) });
}
