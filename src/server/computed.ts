// A view's inputs and per-note formulas as the API takes them (`input=name=value`,
// `formula=name=expression`, both repeatable): read once here, so totals and lists compute the
// same numbers, and a list answers each note with its computed values beside it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { ListQuery } from "@/server/storage/notes";
import type { UserStoreShape } from "@/server/storage/store";
import type { Note } from "@/shared/domain";
import {
  compileNoteFormulas,
  type Context,
  type Expr,
  evaluateNote,
  FormulaError,
  type FormulaResult,
  type HistoryData,
  historyRequestsOf,
  inferInput,
  type InputValue,
  NEEDS_SORT,
  type Row,
  searchesOf,
  usesRunningSum,
} from "@/shared/formula";
import { dayIn } from "@/shared/properties";

import { type HistoryLoader, historyLoader } from "./history-lookups";
import { type HttpError, readListQuery, readTimeZone, refuse } from "./http";

/** What a request's `formula=` and `input=` come to: ready to put in a formula's Context. */
export type Computing = {
  formulas: ReadonlyMap<string, Expr>;
  inputs: Readonly<Record<string, InputValue>>;
  names: readonly string[];
  /** Where each formula starts in its line, which errors point into. */
  offsets: ReadonlyMap<string, number>;
  today: string;
  timeZone: string;
  /** The note a `history("this", …)` names (`this=<id>`). */
  host: string | null;
};

/** A note with what its view's formulas make of it, by name. */
export type NoteWithComputed = Note & { computed?: Record<string, FormulaResult> };

const invalid = (error: FormulaError, label: string) =>
  refuse(
    "invalidFormula",
    400,
    `${label}: ${error.message}`,
    undefined,
    undefined,
    error.span.start,
  );

const splitAt = (text: string) => {
  const at = text.indexOf("=");
  return at < 1 ? null : ([text.slice(0, at).trim().toLowerCase(), text.slice(at + 1)] as const);
};

/** The inputs and formulas a request names, compiled; none when it names neither. */
export const readComputing = (
  params: URLSearchParams,
): Effect.Effect<Computing | null, HttpError> =>
  Effect.gen(function* () {
    const formulaLines = params.getAll("formula");
    const inputParams = params.getAll("input");
    if (!formulaLines.length && !inputParams.length) return null;
    const inputs: Record<string, InputValue> = {};
    for (const text of inputParams) {
      const pair = splitAt(text);
      if (!pair || !/^[a-z_][a-z0-9_]*$/.test(pair[0]))
        return yield* refuse("invalidParam", 400, "input must be name=value");
      inputs[pair[0]] = inferInput(pair[1]);
    }
    const compiled = yield* Effect.try({
      try: () => compileNoteFormulas(formulaLines, Object.keys(inputs)),
      catch: (error) =>
        error instanceof FormulaError ? invalid(error, "formula") : refuse("invalidFormula", 400),
    });
    const timeZone = yield* readTimeZone(params);
    const now = yield* Clock.currentTimeMillis;
    return {
      formulas: compiled.map,
      inputs,
      names: compiled.formulas.map((f) => f.name),
      offsets: new Map(compiled.formulas.map((f) => [f.name, f.offset])),
      today: dayIn(timeZone, now),
      timeZone,
      host: params.get("this"),
    };
  });

/** The searches the formulas' `total(…)` calls read. */
export const computingSearches = (computing: Computing | null) => [
  ...new Set([...(computing?.formulas.values() ?? [])].flatMap(searchesOf)),
];

const context = (
  computing: Computing,
  searches: ReadonlyMap<string, readonly { tags: readonly string[] }[]>,
  ordered?: readonly Row[],
  history?: HistoryData,
): Context => ({
  rows: [],
  formulas: computing.formulas,
  inputs: computing.inputs,
  today: computing.today,
  searches,
  cache: new WeakMap(),
  ...(history && { history }),
  ...(ordered && { ordered, runningCache: new Map() }),
});

/** What each formula comes to for each of `rows`, rows the same objects the context's cache keys on. */
function computeAll(
  computing: Computing,
  searches: ReadonlyMap<string, readonly { tags: readonly string[] }[]>,
  rows: readonly Row[],
  names: readonly string[],
  ordered?: readonly Row[],
  history?: HistoryData,
) {
  const ctx = context(computing, searches, ordered, history);
  const value = (name: string, row: Row) => {
    try {
      return evaluateNote(name, ctx, row);
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error;
      const offset = computing.offsets.get(name)!;
      throw new FormulaError(`${name}: ${error.message}`, {
        start: error.span.start + offset,
        end: error.span.end + offset,
      });
    }
  };
  return rows.map((row) => Object.fromEntries(names.map((name) => [name, value(name, row)])));
}

const failed = (error: unknown) =>
  error instanceof FormulaError
    ? refuse("invalidFormula", 400, error.message, undefined, undefined, error.span.start)
    : refuse("internal", 500);

/** The ids whose past a formula for each of `rows` may read, other searches' notes included. */
export const idsOf = (rows: readonly Row[], searches: ReadonlyMap<string, readonly Row[]>) =>
  [rows, ...searches.values()].flatMap((list) => list.map((r) => String(r.id)));

/** The first of the formulas that accumulates, itself or through another. */
export const runningFormula = (computing: Computing | null) =>
  computing?.names.find((name) =>
    usesRunningSum(computing.formulas.get(name)!, computing.formulas),
  );

/** A search's rows as `running_sum()` adds them, and those the sort can't place. */
export type Accumulation = { ordered: Row[]; unplaced: Row[] };

/**
 * The order `running_sum()` adds a search's notes in: ascending by its sort, a property, a column
 * or another formula, ties by when they were made. Sorting by a running figure would make the
 * order depend on what it comes to, so that is refused.
 */
export const accumulation = (
  store: UserStoreShape,
  query: ListQuery,
  computing: Computing,
  searches: ReadonlyMap<string, readonly Row[]>,
  history: HistoryLoader,
): Effect.Effect<Accumulation, HttpError> =>
  Effect.gen(function* () {
    const { sort, limit: _limit, offset: _offset, ...rest } = query;
    if (!sort) return { ordered: [], unplaced: [] };
    if (!computing.names.includes(sort.by)) {
      const rows = yield* store.orderedRows({ ...rest, sort });
      return { ordered: rows.filter((r) => r.placed), unplaced: rows.filter((r) => !r.placed) };
    }
    if (usesRunningSum(computing.formulas.get(sort.by)!, computing.formulas))
      return yield* refuse(
        "invalidFormula",
        400,
        `${sort.by}: a view can't be sorted by a running sum, which depends on the order`,
      );
    const rows = yield* store.orderedRows(rest);
    const past = yield* history.load(idsOf(rows, searches));
    const keys = yield* Effect.try({
      try: () => computeAll(computing, searches, rows, [sort.by], undefined, past),
      catch: failed,
    });
    const ranked = rows
      .map((row, i) => ({ row, key: keys[i]![sort.by]! }))
      .toSorted((a, b) => compareKeys(a.key, b.key, false));
    return {
      ordered: ranked.filter((r) => r.key.type !== "none").map((r) => r.row),
      unplaced: ranked.filter((r) => r.key.type === "none").map((r) => r.row),
    };
  });

/**
 * A page of a search with the computed values of every note on it. Sorting by a formula's name
 * can't be done in SQL: then every match is worked out, ordered, and the page cut from that.
 */
export const listComputed = (
  store: UserStoreShape,
  params: URLSearchParams,
  query: ListQuery,
  computing: Computing,
  onlyShared = false,
): Effect.Effect<NoteWithComputed[], HttpError> =>
  Effect.gen(function* () {
    const inherited = ["tz", "space"].flatMap((key) => {
      const value = params.get(key);
      return value ? [[key, value] as [string, string]] : [];
    });
    const searches = new Map<string, { id: string; tags: string[] }[]>();
    for (const q of computingSearches(computing)) {
      const other = yield* readListQuery(new URLSearchParams([["q", q], ...inherited]));
      searches.set(
        q,
        yield* store.tagRows({ ...other, hideRecords: false, ...(onlyShared && { shared: true }) }),
      );
    }
    const { sort, limit = 50, offset = 0, ...rest } = query;
    const page = [offset, offset + Math.min(limit, 500)] as const;
    const history = historyLoader(
      store,
      [...computing.formulas.values()].flatMap(historyRequestsOf),
      { host: computing.host, onlyShared, timeZone: computing.timeZone },
    );
    let ordered: readonly Row[] | undefined;
    const attach = (notes: readonly Note[]) =>
      Effect.gen(function* () {
        // A running sum is worked out over every ordered note, not the page's alone.
        const past = yield* history.load(idsOf([...notes, ...(ordered ?? [])], searches));
        return yield* Effect.try({
          try: () => {
            const values = computeAll(computing, searches, notes, computing.names, ordered, past);
            return notes.map((note, i) => ({ ...note, computed: values[i]! }));
          },
          catch: failed,
        });
      });

    const running = runningFormula(computing);
    if (running !== undefined) {
      if (!sort) return yield* refuse("invalidFormula", 400, `${running}: ${NEEDS_SORT}`);
      // A figure counts every entry: what the list leaves out still adds, and is left off the page.
      const found = yield* accumulation(
        store,
        { ...query, hideRecords: false },
        computing,
        searches,
        history,
      );
      ordered = found.ordered;
      // The page reads the very order that was added, backwards when the latest come first, so
      // notes that tie never show their balances out of turn.
      let shown = [...(sort.desc ? found.ordered.toReversed() : found.ordered), ...found.unplaced];
      if (query.hideRecords) {
        const listed = new Set((yield* store.tagRows(rest)).map((r) => r.id));
        shown = shown.filter((r) => listed.has(String(r.id)));
      }
      const notes = yield* store.getMany(shown.slice(...page).map((r) => String(r.id)));
      return yield* attach(notes);
    }

    if (!sort || !computing.names.includes(sort.by))
      return yield* Effect.flatMap(store.list(query), attach);

    // Every match, worked out for the one formula the sort names, then the page of them.
    const everything = yield* store.tagRows({ ...rest });
    const past = yield* history.load(idsOf(everything, searches));
    const keys = yield* Effect.try({
      try: () => computeAll(computing, searches, everything, [sort.by], undefined, past),
      catch: failed,
    });
    const ranked = everything
      .map((row, i) => ({ row, key: keys[i]![sort.by]! }))
      .toSorted((a, b) => compareKeys(a.key, b.key, sort.desc));
    const ids = ranked.slice(...page).map(({ row }) => row.id);
    return yield* Effect.flatMap(store.getMany(ids), attach);
  });

const RANK = { date: 0, number: 1, money: 2, text: 3, none: 4 } as const;

/** Where a value sorts: its kind, then its currency (money), then the value itself. */
function sortKey(value: FormulaResult): [number, string, number | string] {
  if (value.type === "number") return [RANK.number, "", value.number];
  if (value.type === "date") return [RANK.date, "", value.date];
  if (value.type === "text") return [RANK.text, "", value.text];
  if (value.type === "money") {
    const [first] = value.amounts;
    return [RANK.money, first?.currency ?? "", Number(first?.amount ?? 0)];
  }
  return [RANK.none, "", 0];
}

/** Values in order, those with none last whichever way it goes. */
function compareKeys(a: FormulaResult, b: FormulaResult, desc: boolean) {
  const [ra, ca, va] = sortKey(a);
  const [rb, cb, vb] = sortKey(b);
  if (ra === RANK.none || rb === RANK.none)
    return Number(ra === RANK.none) - Number(rb === RANK.none);
  if (ra !== rb) return ra - rb;
  const turn = desc ? -1 : 1;
  if (ca !== cb) return ca < cb ? -1 : 1;
  return va < vb ? -turn : va > vb ? turn : 0;
}
