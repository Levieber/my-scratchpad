// Totals as the API answers them: a view's formulas evaluated over every note a search finds,
// for all of them and for each group, the same for every client (shared/formula.ts).
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { ListQuery } from "@/server/storage/notes";
import type { UserStoreShape } from "@/server/storage/store";
import {
  type Context,
  evaluateFormula,
  FormulaError,
  groupRows,
  historyRequestsOf,
  parseGroup,
  parseTotal,
  searchesOf,
  type TotalsAnswer,
  usesRunningSum,
  type Total,
  type TotalGroup,
} from "@/shared/formula";
import { dayIn } from "@/shared/properties";

import { accumulation, computingSearches, idsOf, readComputing, runningFormula } from "./computed";
import { historyLoader } from "./history-lookups";
import { type HttpError, readListQuery, readTimeZone, refuse } from "./http";

const invalid = (error: FormulaError, offset: number, name?: string) =>
  refuse(
    "invalidFormula",
    400,
    name ? `${name}: ${error.message}` : error.message,
    undefined,
    undefined,
    error.span.start + offset,
  );

const readTotals = (lines: readonly string[]): Effect.Effect<Total[], HttpError> =>
  Effect.forEach(lines, (line) =>
    Effect.try({
      try: () => parseTotal(line),
      catch: (error) =>
        error instanceof FormulaError ? invalid(error, 0) : refuse("invalidFormula", 400),
    }),
  );

const scopedRows = (store: UserStoreShape, onlyShared: boolean) => (query: ListQuery) =>
  // A figure counts every entry, whatever the lists leave out.
  store.tagRows({ ...query, hideRecords: false, ...(onlyShared && { shared: true }) });

type Rows = { id: string; tags: string[] }[];

/**
 * The totals of the search in `params` (`q`, `total` repeated as `Name = formula`, `group`), over
 * every match. With `onlyShared`, the primary search and every `total(query, …)` read shared
 * notes alone, so an unshared note never reaches a figure, and no formula names one.
 */
export const totalsFor = (store: UserStoreShape, params: URLSearchParams, onlyShared = false) =>
  Effect.gen(function* () {
    const totals = yield* readTotals(params.getAll("total"));
    const computing = yield* readComputing(params);
    const groupText = params.get("group");
    let group: TotalGroup | null = null;
    if (groupText) {
      group = parseGroup(groupText);
      if (!group)
        return yield* refuse(
          "invalidParam",
          400,
          "group must be a prefix ending in :, or month:<property>",
        );
    }
    const scoped = scopedRows(store, onlyShared);
    // A cross-search stays in the primary search's Space and time zone, so a budget from another
    // Space never counts against this Space's spending.
    const inherited = ["tz", "space"].flatMap((key) => {
      const value = params.get(key);
      return value ? [[key, value] as [string, string]] : [];
    });
    const read = (q: string) =>
      Effect.flatMap(readListQuery(new URLSearchParams([["q", q], ...inherited])), scoped);
    const primary = yield* readListQuery(params);
    const rows: Rows = yield* scoped(primary);
    const queries = [
      ...new Set([...totals.flatMap((t) => searchesOf(t.expr)), ...computingSearches(computing)]),
    ];
    const searches = new Map<string, Rows>();
    for (const q of queries) searches.set(q, yield* read(q));

    const timeZone = computing?.timeZone ?? (yield* readTimeZone(params));
    const today = computing?.today ?? dayIn(timeZone, yield* Clock.currentTimeMillis);
    const history = historyLoader(
      store,
      [...totals.map((t) => t.expr), ...(computing?.formulas.values() ?? [])].flatMap(
        historyRequestsOf,
      ),
      { host: params.get("this"), onlyShared, timeZone },
    );

    // A total may add up a formula that runs (`max(balance)`), which needs the list's order.
    const reads = computing && runningFormula(computing) !== undefined;
    const needsOrder =
      reads && totals.some((t) => usesRunningSum(t.expr, computing.formulas)) && primary.sort;
    const ordered = needsOrder
      ? (yield* accumulation(
          store,
          { ...primary, hideRecords: false, ...(onlyShared && { shared: true }) },
          computing,
          searches,
          history,
        )).ordered
      : undefined;
    const past = yield* history.load(idsOf(rows, searches));
    const extras = {
      today,
      ...(past && { history: past }),
      ...(computing && { formulas: computing.formulas, inputs: computing.inputs }),
      ...(ordered && { ordered }),
      ...(group && { grouping: group }),
    };
    const evaluate = (context: Context) =>
      Effect.forEach(totals, (total) =>
        Effect.try({
          try: () => ({
            // A line with no `Name =` is named by its own formula, the owner's: not for a visitor.
            name: onlyShared && total.offset === 0 ? "" : total.name,
            value: evaluateFormula(total.expr, { ...extras, ...context }),
          }),
          catch: (error) =>
            error instanceof FormulaError
              ? invalid(error, total.offset, total.name)
              : refuse("internal", 500),
        }),
      );
    const overall = yield* evaluate({ rows, all: rows, searches });
    const groups = group
      ? yield* Effect.forEach(groupRows(rows, group), (g) =>
          Effect.map(
            evaluate({
              rows: g.rows,
              all: rows,
              searches,
              group: { by: group, key: g.key },
            }),
            (t) => ({ key: g.key, totals: t }),
          ),
        )
      : [];
    return { ...(group && { by: group.by }), totals: overall, groups } satisfies TotalsAnswer;
  });
