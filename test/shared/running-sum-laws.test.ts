import { describe, expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import {
  compileNoteFormulas,
  type Context,
  evaluateFormula,
  evaluateNote,
  parseFormula,
} from "@/modules/formulas/domain/formula";

const month = { by: "month", property: "date" } as const;

const entries = fc.array(
  fc.record({
    cents: fc.integer({ min: -100_000, max: 100_000 }),
    currency: fc.constantFrom("brl", "usd"),
    month: fc.integer({ min: 1, max: 12 }),
  }),
  { minLength: 1, maxLength: 20 },
);

const rowsOf = (list: { cents: number; currency: string; month: number }[]) =>
  list
    .toSorted((a, b) => a.month - b.month)
    .map((e, id) => ({
      id,
      tags: [
        `date:2026-${String(e.month).padStart(2, "0")}-01`,
        `amount:${e.currency}${(e.cents / 100).toFixed(2)}`,
      ],
    }));

const inCurrency = (value: ReturnType<typeof evaluateFormula>, currency: string) =>
  value.type === "money" ? value.amounts.find((a) => a.currency === currency)?.amount : undefined;

describe("running_sum laws", () => {
  law("each note's balance is the start plus its currency's values so far", {
    statement: "a note's running sum is the start plus sum() of the same currency up to it",
    authority: "src/modules/docs/server/manual/en/formulas.md, A balance",
    limits: "dated money entries already in order; the server's ordering has its own tests",
    inputs: entries,
    check: (list) => {
      const rows = rowsOf(list);
      const { map } = compileNoteFormulas(["b = running_sum(amount, brl 7)"]);
      const context: Context = { rows: [], formulas: map, ordered: rows };
      for (const [at, row] of rows.entries()) {
        const currency = /amount:([a-z]{3})/.exec(row.tags[1]!)![1]!;
        const so = rows.slice(0, at + 1).filter((r) => r.tags[1]!.includes(currency));
        const sum = evaluateFormula(
          parseFormula(currency === "brl" ? "sum(amount) + brl 7" : "sum(amount)"),
          { rows: so },
        );
        const got = evaluateNote("b", context, row);
        expect(inCurrency(got, currency)).toBe(inCurrency(sum, currency));
        expect(got.type === "money" && got.amounts.length).toBe(1);
      }
    },
  });

  law("the last month's balance is the current balance", {
    statement: "grouped by month, the latest group equals the ungrouped running sum",
    authority: "src/modules/docs/server/manual/en/formulas.md, A balance",
    limits: "dated entries; a note without a date is left out of a grouped figure",
    inputs: entries,
    check: (list) => {
      const rows = rowsOf(list);
      const expr = parseFormula("running_sum(amount)");
      const last = rows.at(-1)!.tags[0]!.slice(5, 12);
      const grouped = evaluateFormula(expr, {
        rows,
        all: rows,
        grouping: month,
        group: { by: month, key: last },
      });
      expect(grouped).toEqual(evaluateFormula(expr, { rows }));
    },
  });
});
