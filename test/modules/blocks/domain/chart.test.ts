import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import {
  chartOfHistory,
  chartOfTotals,
  chartScale,
  figuresOnly,
  numberOf,
} from "@/modules/blocks/domain/chart";
import type { FormulaResult, TotalsAnswer } from "@/modules/formulas/domain/formula";

const money = (...amounts: [string, string][]): FormulaResult => ({
  type: "money",
  amounts: amounts.map(([currency, amount]) => ({ currency, amount })),
});
const answer = (
  groups: [string | null, FormulaResult][],
  by?: TotalsAnswer["by"],
): TotalsAnswer => ({
  ...(by && { by }),
  totals: [],
  groups: groups.map(([key, value]) => ({ key, totals: [{ name: "Spent", value }] })),
});

describe("chartOfTotals", () => {
  test("months run oldest first, and the notes with none stay last", () => {
    const data = chartOfTotals(
      answer([
        ["2026-03", { type: "number", number: 3 }],
        ["2026-01", { type: "number", number: 1 }],
        [null, { type: "number", number: 9 }],
      ]),
    );
    expect(data.keys).toEqual(["2026-01", "2026-03", null]);
    expect(data.series).toEqual([
      {
        unit: "",
        values: [1, 3, 9].map((number) => ({ type: "number", number })),
      },
    ]);
  });

  test("keeps how the groups were made, which names the notes in none", () => {
    expect(chartOfTotals(answer([], "month")).by).toBe("month");
    expect(chartOfTotals(answer([]))).not.toHaveProperty("by");
  });

  test("each currency is its own series, with a gap where a group has none of it", () => {
    const data = chartOfTotals(
      answer([
        ["food", money(["brl", "10.00"], ["usd", "2.00"])],
        ["rent", money(["brl", "90.00"])],
        ["none", money()],
      ]),
    );
    expect(data.keys).toEqual(["food", "none", "rent"]);
    expect(data.series).toEqual([
      { unit: "brl", values: [money(["brl", "10.00"]), null, money(["brl", "90.00"])] },
      { unit: "usd", values: [money(["usd", "2.00"]), null, null] },
    ]);
  });

  test("a plain zero among money is a group with nothing to add, not a scale", () => {
    const data = chartOfTotals(
      answer([
        ["food", money(["brl", "10.00"])],
        ["none", { type: "number", number: 0 }],
      ]),
    );
    expect(data.series).toEqual([{ unit: "brl", values: [money(["brl", "10.00"]), null] }]);
  });

  test("a figure that is no number draws nothing", () => {
    expect(chartOfTotals(answer([["a", { type: "date", date: "2026-01-01" }]])).series).toEqual([]);
  });
});

test("figuresOnly drops the columns a series has nothing in", () => {
  const usd = { unit: "usd", values: [null, money(["usd", "2.00"])] };
  expect(figuresOnly(["food", "travel"], usd)).toEqual({
    keys: ["travel"],
    series: { unit: "usd", values: [money(["usd", "2.00"])] },
  });
});

describe("chartOfHistory", () => {
  test("reads rows newest first as points oldest first, one series per currency", () => {
    const data = chartOfHistory([
      { value: "usd30", date: "2026-03-01" },
      { value: null, date: "2026-02-01" },
      { value: "brl100", date: "2026-01-01" },
    ]);
    expect(data.keys).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
    expect(data.series).toEqual([
      { unit: "brl", values: [money(["brl", "100"]), null, null] },
      { unit: "usd", values: [null, null, money(["usd", "30"])] },
    ]);
  });
});

test("a history keeps a recorded zero beside money", () => {
  const data = chartOfHistory([
    { value: "brl5", date: "2026-02-01" },
    { value: "0", date: "2026-01-01" },
  ]);
  expect(data.series).toEqual([
    { unit: "", values: [{ type: "number", number: 0 }, null] },
    { unit: "brl", values: [null, money(["brl", "5"])] },
  ]);
});

const raw = fc.oneof(
  fc.constant(null),
  fc.constantFrom("soon", "2026-01-01"),
  fc.integer({ min: -500, max: 500 }).map(String),
  fc
    .tuple(fc.constantFrom("brl", "usd"), fc.integer({ min: -500, max: 500 }))
    .map((p) => p.join("")),
);

law("chart series", {
  statement: "a series holds one unit, and every number or money row is plotted once",
  authority: "pad-chart's summary: currencies are never mixed",
  limits: "history rows; two currencies",
  inputs: fc.array(raw, { maxLength: 12 }),
  check: (values) => {
    const rows = values.map((value, i) => ({ value, date: `2026-01-${String(i + 10)}` }));
    const { keys, series } = chartOfHistory(rows);
    expect(keys).toEqual(rows.map((r) => r.date).toReversed());
    for (const { unit, values: points } of series) {
      expect(points).toHaveLength(keys.length);
      for (const point of points) {
        if (point === null) continue;
        expect(point.type === "money" ? point.amounts.map((a) => a.currency) : [""]).toEqual([
          unit,
        ]);
      }
    }
    const plotted = series.flatMap((s) => s.values.filter((v) => v !== null));
    const chartable = values.filter((v) => v !== null && /^([a-z]{3})?-?\d+$/.test(v));
    expect(plotted).toHaveLength(chartable.length);
  },
});

law("chart scale", {
  statement: "every value lands inside the plot, higher values never lower, zero kept for bars",
  authority: "chartScale's contract",
  limits: "finite values",
  inputs: fc.record({
    values: fc.array(fc.double({ min: -1e9, max: 1e9, noNaN: true }), { minLength: 1 }),
    fromZero: fc.boolean(),
  }),
  check: ({ values, fromZero }) => {
    const at = chartScale(values, fromZero);
    const sorted = values.toSorted((a, b) => a - b);
    const places = sorted.map(at);
    for (const place of places) {
      expect(place).toBeGreaterThanOrEqual(0);
      expect(place).toBeLessThanOrEqual(100);
    }
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    if (fromZero) {
      expect(at(0)).toBeGreaterThanOrEqual(0);
      expect(at(0)).toBeLessThanOrEqual(100);
    }
  },
});

test("numberOf reads a figure as the number its mark is as tall as", () => {
  expect(numberOf(money(["brl", "-4.50"]))).toBe(-4.5);
  expect(numberOf({ type: "number", number: 7 })).toBe(7);
});
