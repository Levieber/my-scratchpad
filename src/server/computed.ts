// A view's inputs and per-note formulas as the API takes them (`input=name=value`,
// `formula=name=expression`, both repeatable): read once here, so totals and lists compute the
// same numbers, and a list answers each note with its computed values beside it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { ListQuery } from "@/server/storage/notes";
import type { Store } from "@/server/storage/store";
import type { Note } from "@/shared/domain";
import {
  compileNoteFormulas,
  type Context,
  type Expr,
  evaluateNote,
  FormulaError,
  type FormulaResult,
  inferInput,
  type InputValue,
  searchesOf,
} from "@/shared/formula";
import { dayIn } from "@/shared/properties";

import { type HttpError, readListQuery, readTimeZone, refuse } from "./http";

/** What a request's `formula=` and `input=` come to: ready to put in a formula's Context. */
export type Computing = {
  formulas: ReadonlyMap<string, Expr>;
  inputs: Readonly<Record<string, InputValue>>;
  names: readonly string[];
  today: string;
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
      today: dayIn(timeZone, now),
    };
  });

/** The searches the formulas' `total(…)` calls read. */
export const computingSearches = (computing: Computing | null) => [
  ...new Set([...(computing?.formulas.values() ?? [])].flatMap(searchesOf)),
];

const context = (
  computing: Computing,
  searches: ReadonlyMap<string, readonly { tags: readonly string[] }[]>,
): Context => ({
  rows: [],
  formulas: computing.formulas,
  inputs: computing.inputs,
  today: computing.today,
  searches,
  cache: new WeakMap(),
});

/** What each formula comes to for each of `rows`, rows the same objects the context's cache keys on. */
function computeAll<R extends { tags: readonly string[] }>(
  computing: Computing,
  searches: ReadonlyMap<string, readonly { tags: readonly string[] }[]>,
  rows: readonly R[],
  names: readonly string[],
) {
  const ctx = context(computing, searches);
  return rows.map((row) =>
    Object.fromEntries(names.map((name) => [name, evaluateNote(name, ctx, row)])),
  );
}

const failed = (error: unknown) =>
  error instanceof FormulaError
    ? refuse("invalidFormula", 400, error.message, undefined, undefined, error.span.start)
    : refuse("internal", 500);

/**
 * A page of a search with the computed values of every note on it. Sorting by a formula's name
 * can't be done in SQL: then every match is worked out, ordered, and the page cut from that.
 */
export const listComputed = (
  store: Store["Service"],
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
    const by = sort && computing.names.includes(sort.by) ? sort : null;
    const attach = (notes: readonly Note[]) =>
      Effect.try({
        try: () => {
          const values = computeAll(computing, searches, notes, computing.names);
          return notes.map((note, i) => ({ ...note, computed: values[i]! }));
        },
        catch: failed,
      });
    if (!by) return yield* Effect.flatMap(store.list(query), attach);

    // Every match, worked out for the one formula the sort names, then the page of them.
    const everything = yield* store.tagRows({ ...rest });
    const keys = yield* Effect.try({
      try: () => computeAll(computing, searches, everything, [by.by]),
      catch: failed,
    });
    const ranked = everything
      .map((row, i) => ({ row, key: keys[i]![by.by]! }))
      .toSorted((a, b) => compareKeys(a.key, b.key, by.desc));
    const ids = ranked.slice(offset, offset + Math.min(limit, 500)).map(({ row }) => row.id);
    const notes = yield* Effect.forEach(ids, (id) => Effect.orDie(store.get(id)));
    return yield* attach(notes);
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
