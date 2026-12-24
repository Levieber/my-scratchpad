import { describe, expect, test } from "bun:test";

import {
  type Context,
  evaluateFormula,
  evaluateNote,
  compileNoteFormulas,
  FormulaError,
  type FormulaResult,
  FORMULAS_VERSION,
  type HistoryEntry,
  historyKey,
  historyRequestsOf,
  parseFormula,
  type Row,
  runningNames,
} from "@/modules/formulas/domain/formula";
import { ruled } from "@/shared/domain/rules";

/** Entries as the server builds them: a date per change, `null` where the property was cleared. */
const entries = (...changes: [date: string, value: string | null, delta?: string][]) =>
  changes.map(([date, value, delta]): HistoryEntry => ({ date, value, delta: delta ?? null }));

const RENT = entries(
  ["2025-01-10", "brl2000"],
  ["2026-01-05", "brl2100", "brl100.00"],
  ["2026-06-01", null],
  ["2026-07-01", "brl2250.50"],
);
const history = {
  changes: new Map([
    [historyKey("rent", "amount"), RENT],
    [
      historyKey("back", "amount"),
      entries(["2026-01-01", "1"], ["2026-02-01", "2"], ["2026-03-01", "1"]),
    ],
    [
      historyKey("gap", "amount"),
      entries(["2026-01-01", "5"], ["2026-02-01", null], ["2026-03-01", "5"]),
    ],
    [historyKey("mixed", "amount"), entries(["2026-01-01", "brl10"], ["2026-02-01", "usd10"])],
  ]),
  targets: new Map([
    ["Rent", { id: "rent" }],
    ["this", { id: "rent" }],
    ["Mixed", { id: "mixed" }],
    ["Gone", { error: ruled("noteUntitled", "Gone") }],
    ["Private", null],
  ]),
};
const context: Context = { rows: [], history, today: "2026-12-17" };

const money = (amount: string, currency = "brl"): FormulaResult => ({
  type: "money",
  amounts: [{ currency, amount }],
});
const number = (n: number): FormulaResult => ({ type: "number", number: n });
const none: FormulaResult = { type: "none" };

const row = (id: string): Row => ({ id, tags: [] });
/** What a per-note formula comes to for one note. */
const forNote = (source: string, id = "rent", extra: Partial<Context> = {}) => {
  const { map } = compileNoteFormulas([`x = ${source}`]);
  return evaluateNote("x", { ...context, formulas: map, ...extra }, row(id));
};
const total = (source: string, extra: Partial<Context> = {}) =>
  evaluateFormula(parseFormula(source), { ...context, ...extra });

const fails = (source: string) => {
  try {
    parseFormula(source);
  } catch (error) {
    if (error instanceof FormulaError) return { message: error.message, position: error.position };
    throw error;
  }
  throw new Error(`${source} reads`);
};

describe("history functions for each note", () => {
  test("first, previous and count", () => {
    expect(forNote("history_first(amount)")).toEqual(money("2000.00"));
    expect(forNote("history_prev(amount)")).toEqual(money("2100.00"));
    expect(forNote("history_count(amount)")).toEqual(number(3));
    expect(forNote("history_prev(amount)", "back")).toEqual(number(2));
    expect(forNote("history_count(amount)", "back")).toEqual(number(3));
  });

  test("distinct counts each value once, however often it came back", () => {
    expect(forNote("history_distinct(amount)", "back")).toEqual(number(2));
    expect(forNote("history_count(amount)", "back")).toEqual(number(3));
    expect(forNote("history_distinct(amount)", "gap")).toEqual(number(1));
    expect(forNote("history_distinct(amount)", "unknown")).toEqual(number(0));
  });

  test("a value cleared and set again has no previous distinct value", () => {
    expect(forNote("history_prev(amount)", "gap")).toEqual(none);
  });

  test("a property never set is nothing, counted 0", () => {
    expect(forNote("history_first(amount)", "unknown")).toEqual(none);
    expect(forNote("history_prev(amount)", "unknown")).toEqual(none);
    expect(forNote("history_count(amount)", "unknown")).toEqual(number(0));
  });

  test("as of a date, written, read or relative to today", () => {
    const at = (date: string) => forNote(`history_at(amount, ${date})`);
    expect(at('"2025-01-09"')).toEqual(none);
    expect(at('"2025-01-10"')).toEqual(money("2000.00"));
    expect(at('date("2026-02-01")')).toEqual(money("2100.00"));
    expect(at('"2026-06-15"')).toEqual(none);
    expect(at('"-365d"')).toEqual(money("2000.00"));
    expect(at('"today"')).toEqual(money("2250.50"));
    expect(at("today() - 300")).toEqual(money("2100.00"));
    expect(() => at('"last year"')).toThrow(FormulaError);
    expect(() => at("5")).toThrow(FormulaError);
  });

  test("keeps minor units, and currencies never convert", () => {
    expect(forNote("history_at(amount, today()) - history_first(amount)")).toEqual(money("250.50"));
    expect(() => forNote("history_first(amount) - history_at(amount, today())", "mixed")).toThrow(
      /currencies/,
    );
    expect(() => total('history("Mixed", "amount", max(value))')).toThrow(FormulaError);
  });

  test("inside an aggregate, over each note", () => {
    const rows = [row("rent"), row("back")];
    expect(total("sum(history_count(amount))", { rows })).toEqual(number(6));
  });

  test("outside a note says to aggregate", () => {
    expect(() => total("history_count(amount)")).toThrow(/note by note/);
  });
});

describe("history()", () => {
  test("aggregates one note's entries, clears left out", () => {
    expect(total('history("Rent", "amount", max(value))')).toEqual(money("2250.50"));
    expect(total('history("Rent", "amount", min(value))')).toEqual(money("2000.00"));
    expect(total('history("Rent", "Amount", count())')).toEqual(number(3));
    expect(total('history("this", "amount", sum(delta))')).toEqual(money("100.00"));
    expect(total('history("Rent", "amount", max(date))')).toEqual({
      type: "date",
      date: "2026-07-01",
    });
    expect(total('history("Rent", "amount", count(date >= date("2026-01-01")))')).toEqual(
      number(2),
    );
  });

  test("view formulas and inputs named like a row's fields don't stand in for them", () => {
    const { map } = compileNoteFormulas(["value = 1"]);
    const inputs = { delta: { type: "number", value: "9" } } as const;
    expect(total('history("Rent", "amount", max(value))', { formulas: map, inputs })).toEqual(
      money("2250.50"),
    );
    expect(total('history("Rent", "amount", sum(delta))', { inputs })).toEqual(money("100.00"));
  });

  test("a note a visitor can't read is nothing, never a count", () => {
    expect(total('history("Private", "amount", count())')).toEqual(none);
  });

  test("a note that isn't there points at its name", () => {
    expect(() => total('history("Gone", "amount", count())')).toThrow("No note is titled");
  });

  test("works as a formula for each note", () => {
    expect(forNote('history("Rent", "amount", count())', "other")).toEqual(number(3));
  });

  test.each([
    ['sum(history("a", "b", count()))', "history() can't be inside an aggregate", 4],
    ['total("q", history("a", "b", count()))', "history() can't be inside", 11],
    ['history("a", "b", history("c", "d", count()))', "history() can't be inside", 18],
    ['history("a", "b", total("q", count()))', "total() can't be inside history()", 18],
    ['history("a", "b", sum(whole(count())))', "whole() can't", 22],
    ['history("a", "b", running_sum(value))', "running_sum()", 18],
    ['history("a", "b", sum(history_first(c)))', "history_first() can't be inside history()", 22],
    ['history(a, "b", count())', "history() starts with the note", 8],
    ['history("a", b, count())', "names the property", 13],
    ['history("a", "b:c", count())', "names the property", 13],
    ['history("a", "b")', "takes 3 arguments", 0],
    ["history_first(1)", "takes a property", 14],
    ["history_at(a + 1, today())", "takes a property", 11],
  ])("%s is refused", (source, message, position) => {
    const failure = fails(source);
    expect(failure.message).toContain(message);
    expect(failure.position).toBe(position);
  });
});

describe("what a formula asks of the server", () => {
  test("lists each note and property it reads", () => {
    expect(
      historyRequestsOf(
        parseFormula(
          'sum(history_first(amount) - history_at(price, "-1d")) + history("Rent", "Amount", count())',
        ),
      ),
    ).toEqual([
      { from: null, property: "amount" },
      { from: null, property: "price" },
      { from: "Rent", property: "amount" },
    ]);
    expect(historyRequestsOf(parseFormula("sum(amount)"))).toEqual([]);
  });

  test("a history argument is a property, not another formula", () => {
    expect(() => compileNoteFormulas(["amount = history_first(amount)"])).not.toThrow();
    expect(runningNames(["a = running_sum(b)", "c = history_first(a)"])).toEqual(new Set(["a"]));
  });

  test("is version 4", () => expect(FORMULAS_VERSION).toBe(4));
});
