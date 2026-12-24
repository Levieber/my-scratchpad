import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { evaluateFormula, historyKey, parseFormula } from "@/modules/formulas/domain/formula";
import { propertyChanges, type TaggedRevision } from "@/modules/properties/domain/property-history";

const value = fc.option(fc.constantFrom("brl1", "brl2.50", "brl3"), { nil: null });

const revisionsOf = (values: readonly (string | null)[]): TaggedRevision[] =>
  values.map((v, i) => ({
    id: i + 1,
    tags: v === null ? [] : [`amount:${v}`],
    author: "human",
    updated_at: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
  }));

const figures = (values: readonly (string | null)[]) => {
  const history = {
    changes: new Map([
      [
        historyKey("a", "amount"),
        propertyChanges(revisionsOf(values), "amount", { timeZone: "UTC" }),
      ],
    ]),
    targets: new Map([["a", { id: "a" }]]),
  };
  const run = (source: string) =>
    evaluateFormula(parseFormula(source), { rows: [{ id: "a", tags: [] }], history });
  return {
    count: run("sum(history_count(amount))"),
    rows: run('history("a", "amount", count())'),
    first: run("max(history_first(amount))"),
    previous: run("max(history_prev(amount))"),
    total: run('history("a", "amount", sum(value))'),
  };
};

const inputs = fc.array(value, { minLength: 1 });
const authority = "src/modules/docs/server/manual/en/formulas.md";

law("history_count is the rows history() aggregates", {
  statement: "`history_count(p)` on a note equals `history(note, p, count())`.",
  authority,
  limits: "One property of one note, one revision a day.",
  inputs,
  check: (values) => {
    const { count, rows } = figures(values);
    expect(count).toEqual(rows);
  },
});

law("an unchanged revision changes no history figure", {
  statement: "A revision that leaves the value as it was adds no entry, whatever is read.",
  authority,
  limits: "The repeat is saved the day after the value it repeats.",
  inputs: fc.tuple(inputs, fc.nat()),
  check: ([values, at]) => {
    const i = at % values.length;
    const repeated = [...values.slice(0, i + 1), values[i]!, ...values.slice(i + 1)];
    expect(figures(repeated)).toEqual(figures(values));
  },
});
