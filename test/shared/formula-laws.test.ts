// Formulas (src/modules/formulas/domain/formula.ts) as laws: amounts are generated as whole minor units, spelled
// into tags, and totalled by a model that is plain integer arithmetic.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import {
  type Expr,
  evaluateFormula,
  FormulaError,
  groupRows,
  parseFormula,
  printFormula,
} from "@/modules/formulas/domain/formula";

const CURRENCIES = ["brl", "usd", "jpy", "kwd"] as const;
const EXPONENT = { brl: 2, usd: 2, jpy: 0, kwd: 3 } as const;
type Currency = (typeof CURRENCIES)[number];

const spell = (currency: Currency, minor: number) => {
  const digits = EXPONENT[currency];
  const abs = String(Math.abs(minor)).padStart(digits + 1, "0");
  const whole = abs.slice(0, abs.length - digits);
  return `${currency}${minor < 0 ? "-" : ""}${whole}${digits ? `.${abs.slice(-digits)}` : ""}`;
};

const amount = fc.record({
  currency: fc.constantFrom(...CURRENCIES),
  minor: fc.integer({ min: -2_000_000_000, max: 2_000_000_000 }),
});

const sumOf = (list: readonly { currency: Currency; minor: number }[]) => {
  const totals = new Map<string, bigint>();
  for (const { currency, minor } of list)
    totals.set(currency, (totals.get(currency) ?? 0n) + BigInt(minor));
  return [...totals]
    .map(([currency, minorUnits]) => [currency, minorUnits] as const)
    .toSorted(([a], [b]) => (a < b ? -1 : 1));
};

const figures = (result: ReturnType<typeof evaluateFormula>) =>
  result.type === "money"
    ? result.amounts.map(({ currency, amount: text }) => {
        const digits = EXPONENT[currency as Currency];
        return [currency, BigInt(text.replace(".", "")), digits] as const;
      })
    : [];

law("sum(x) adds money exactly, per currency, whatever the order", {
  statement:
    "The sum of money is the exact integer sum of each currency's minor units, one figure per currency, the same in any order of the notes.",
  authority: "src/modules/docs/server/manual/en/formulas.md",
  limits: "Four currencies of different exponents, up to 12 notes of up to ±2 billion minor units.",
  inputs: fc.array(amount, { maxLength: 12 }),
  runs: 500,
  check: (list) => {
    const rows = list.map(({ currency, minor }) => ({ tags: [`a:${spell(currency, minor)}`] }));
    const sum = (r: typeof rows) => evaluateFormula(parseFormula("sum(a)"), { rows: r });
    const expected = sumOf(list).filter(() => true);
    const got = figures(sum(rows)).map(([c, m]) => [c, m] as const);
    expect(got).toEqual(expected.map(([c, m]) => [c, m] as const));
    expect(sum(rows.toReversed())).toEqual(sum(rows));
  },
});

law("adding two different currencies is always an error", {
  statement: "`+` and `-` on money of two currencies fail with a FormulaError, never converting.",
  authority: "src/modules/docs/server/manual/en/formulas.md",
  limits: "Literal amounts of the four generated currencies.",
  inputs: fc.record({ a: amount, b: amount }).filter(({ a, b }) => a.currency !== b.currency),
  check: ({ a, b }) => {
    for (const op of ["+", "-"]) {
      const source = `${a.currency} ${Math.abs(a.minor)} ${op} ${b.currency} ${Math.abs(b.minor)}`;
      expect(() => evaluateFormula(parseFormula(source), { rows: [] })).toThrow(FormulaError);
    }
  },
});

law("grouping partitions the notes it groups", {
  statement:
    "Grouping by month puts every note in exactly one group (notes without a date in the group of none), months newest first and none last.",
  authority: "src/modules/docs/server/manual/en/formulas.md",
  limits: "Days of 2025 and 2026; prefix grouping is an example test (a note may be in several).",
  inputs: fc.array(
    fc.option(
      fc.record({
        year: fc.constantFrom(2025, 2026),
        month: fc.integer({ min: 1, max: 12 }),
        day: fc.integer({ min: 1, max: 28 }),
      }),
      { nil: undefined },
    ),
    { maxLength: 15 },
  ),
  check: (days) => {
    const rows = days.map((d, id) => ({
      id,
      tags: d
        ? [`date:${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`]
        : [],
    }));
    const groups = groupRows(rows, { by: "month", property: "date" });
    expect(groups.flatMap((g) => g.rows.map((r) => r.id)).toSorted((a, b) => a - b)).toEqual(
      rows.map((r) => r.id),
    );
    const keys = groups.map((g) => g.key);
    const dated = keys.filter((k): k is string => k !== null);
    expect(dated).toEqual(dated.toSorted().toReversed());
    if (keys.includes(null)) expect(keys.at(-1)).toBeNull();
  },
});

const node = (n: object) => ({ start: 0, end: 0, ...n }) as Expr;

const leaf: fc.Arbitrary<Expr> = fc.oneof(
  fc.integer({ min: 0, max: 999 }).map((value) => node({ t: "num", value })),
  fc.constantFrom("amount", "due-date").map((name) => node({ t: "prop", name })),
  fc
    .tuple(fc.constantFrom(...CURRENCIES), fc.integer({ min: 0, max: 99 }))
    .map(([currency, n]) => node({ t: "money", currency, amount: String(n) })),
);

const expr: fc.Arbitrary<Expr> = fc.letrec<{ node: Expr }>((tie) => ({
  node: fc.oneof(
    { depthSize: "small", maxDepth: 3 },
    leaf,
    fc
      .tuple(fc.constantFrom("+", "-", "*", "/", "<", ">=", "=="), tie("node"), tie("node"))
      .map(([op, left, right]) => node({ t: "bin", op, left, right })),
    tie("node").map((arg) => node({ t: "neg", arg })),
    tie("node").map((arg) => node({ t: "call", name: "sum", args: [arg] })),
  ),
})).node;

// Positions say where in the text a node was; the tree compared is what it means.
const meaning = (e: unknown): unknown =>
  JSON.parse(
    JSON.stringify(e, (key, value) => (key === "start" || key === "end" ? undefined : value)),
  );

law("printing a formula reads back as the same formula", {
  statement: "parse(print(tree)) is the tree, whatever its nesting and operators.",
  authority: "src/modules/formulas/domain/formula.ts",
  limits:
    "Trees of numbers, properties, money, arithmetic, comparisons, negation and sum(); nested aggregates are refused by the parser (an example test), so the law prints only what the parser can read back.",
  inputs: expr,
  runs: 500,
  check: (tree) => {
    const text = printFormula(tree);
    let read: Expr;
    try {
      read = parseFormula(text);
    } catch (error) {
      // sum(sum(x)) and the like are refused on purpose, whatever they print as.
      if (error instanceof FormulaError && /inside another aggregate/.test(error.message)) return;
      throw error;
    }
    expect(meaning(read)).toEqual(meaning(tree));
  },
});
