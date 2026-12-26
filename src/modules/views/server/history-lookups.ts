// The past values a request's formulas read (`historyRequestsOf`), fetched ahead of evaluating
// them, so formulas/domain/formula.ts stays pure: every note's revisions in one query, never one per row.
import * as Effect from "effect/Effect";

import { refuse } from "@/app/server/http";
import { Limit } from "@/app/storage/limit";
import type { UserStoreShape } from "@/app/storage/store";
import { pageFor } from "@/modules/blocks/domain/forms";
import {
  type HistoryData,
  historyKey,
  type HistoryRequest,
  type HistoryTarget,
} from "@/modules/formulas/domain/formula";
import { propertyChanges } from "@/modules/properties/domain/property-history";
import { ruled } from "@/shared/domain/rules";

export type HistoryOptions = {
  /** The note `this` names in a `history()`: the one holding the block, when a request says. */
  host: string | null;
  /** A visitor's read: a note that isn't shared is as one that doesn't exist. */
  onlyShared: boolean;
  timeZone: string;
};

const noTarget = (from: string, reason: "ambiguous" | "none") => {
  if (from === "this") return ruled("formulaHistoryThis");
  return ruled(reason === "ambiguous" ? "noteAmbiguous" : "noteUntitled", from);
};

export const resolveNote = (
  store: UserStoreShape,
  from: string,
  { host, onlyShared }: Pick<HistoryOptions, "host" | "onlyShared">,
) =>
  Effect.gen(function* () {
    const name = from === "this" ? (host ?? "") : from;
    const { byId, byTitle } = yield* store.pagesNamed(name);
    // `this` is the host's id alone: a note titled with that id's text is not it.
    const page = pageFor(name, "", byId, from === "this" ? [] : byTitle);
    if (!page.ok) return onlyShared ? null : { error: noTarget(from, page.reason) };
    if (onlyShared && !(yield* store.linksOf([{ id: page.id }])).has(page.id)) return null;
    return { id: page.id };
  });

/**
 * A loader of `requests`' histories: `load` fetches what the notes it is given (and those named)
 * need and aren't fetched yet, and answers one object that grows with each call, or undefined
 * when the formulas read no history. The caller hands in only notes its reader may see.
 */
export const historyLoader = (
  store: UserStoreShape,
  requests: readonly HistoryRequest[],
  options: HistoryOptions,
) => {
  const own = new Set(requests.flatMap((r) => (r.from === null ? [r.property] : [])));
  const named = requests.flatMap((r) => (r.from === null ? [] : [r]));
  const changes = new Map<string, ReturnType<typeof propertyChanges>>();
  const targets = new Map<string, HistoryTarget>();
  const fetched = new Set<string>();
  const data: HistoryData = { changes, targets };
  const properties = new Set(requests.map((r) => r.property));

  const load = (ids: Iterable<string | number>) =>
    Effect.gen(function* () {
      if (!requests.length) return undefined;
      // Before a named note is looked up, so the answer never says whether it is there.
      if (yield* Limit) return yield* refuse("forbidden", 403, ruled("limitedCredential"));
      for (const { from } of named)
        if (!targets.has(from!)) targets.set(from!, yield* resolveNote(store, from!, options));
      const wanted = new Set([
        ...(own.size ? [...ids].map(String) : []),
        ...[...targets.values()].flatMap((t) => (t && "id" in t ? [t.id] : [])),
      ]);
      const missing = [...wanted].filter((id) => !fetched.has(id));
      if (!missing.length) return data;
      const revisions = yield* store.tagHistories(missing);
      for (const id of missing) {
        fetched.add(id);
        for (const property of properties)
          changes.set(
            historyKey(id, property),
            propertyChanges(revisions.get(id) ?? [], property, options),
          );
      }
      return data;
    });
  return { load };
};

export type HistoryLoader = ReturnType<typeof historyLoader>;
