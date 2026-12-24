// Comparisons and sorting of properties (src/modules/properties/domain/properties.ts) as laws: values are
// generated as what they mean and spelled into tags, so the model never reads a tag back.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import {
  matcherOf,
  parseCondition,
  readValue,
  sortNotes,
} from "@/modules/properties/domain/properties";

type Meant =
  | { type: "date"; date: string }
  | { type: "number"; cents: number }
  | { type: "money"; currency: "brl" | "usd"; cents: number };

const spell = (v: Meant) =>
  v.type === "date"
    ? v.date
    : `${v.type === "money" ? v.currency : ""}${(v.cents / 100).toFixed(2)}`;

const day = fc.integer({ min: 1, max: 28 }).map((d) => `2026-02-${String(d).padStart(2, "0")}`);
const cents = fc.integer({ min: -500, max: 500 });
const value: fc.Arbitrary<Meant> = fc.oneof(
  fc.record({ type: fc.constant("date" as const), date: day }),
  fc.record({ type: fc.constant("number" as const), cents }),
  fc.record({
    type: fc.constant("money" as const),
    currency: fc.constantFrom("brl" as const, "usd" as const),
    cents,
  }),
);

const OPS = ["<", "<=", ">", ">="] as const;
const holds = (a: number | string, op: (typeof OPS)[number], b: number | string) =>
  op === "<" ? a < b : op === "<=" ? a <= b : op === ">" ? a > b : a >= b;

law("a comparison matches the values of a type it fits, and only those", {
  statement:
    "A date compares with dates; a plain number with numbers and money of any currency; money with money of its own currency.",
  authority: "src/modules/properties/domain/properties.ts",
  limits: "February 2026 and amounts from -5 to 5; relative operands are example tests.",
  inputs: fc.record({ held: value, op: fc.constantFrom(...OPS), operand: value }),
  runs: 500,
  run: ({ held, op, operand }) =>
    matcherOf(parseCondition(`p${op}${spell(operand)}`)!, "2026-02-01")(`p:${spell(held)}`),
  model: ({ held, op, operand }) => {
    if (operand.type === "date") return held.type === "date" && holds(held.date, op, operand.date);
    if (held.type === "date") return false;
    if (operand.type === "money" && (held.type !== "money" || held.currency !== operand.currency))
      return false;
    return holds(held.cents, op, operand.cents);
  },
});

const RANK = { date: 0, number: 1, money: 2 } as const;
const compare = (a: Meant, b: Meant, turn: 1 | -1): number => {
  if (a.type !== b.type) return RANK[a.type] - RANK[b.type];
  if (a.type === "money" && b.type === "money" && a.currency !== b.currency)
    return a.currency < b.currency ? -1 : 1;
  const x = a.type === "date" ? a.date : a.cents;
  const y = b.type === "date" ? b.date : b.cents;
  return x === y ? 0 : (x < y ? -1 : 1) * turn;
};

law("a sort orders by each note's first value, ties as they came, without it last", {
  statement:
    "Notes order by their earliest value (dates, numbers, money by currency), descending turning values only; notes without the property come last; equal notes keep their order.",
  authority: "src/modules/properties/domain/properties.ts",
  limits: "Up to 8 notes of up to 2 values; text values are example tests.",
  inputs: fc.record({
    notes: fc.array(fc.array(value, { maxLength: 2 }), { maxLength: 8 }),
    desc: fc.boolean(),
  }),
  runs: 300,
  run: ({ notes, desc }) =>
    sortNotes(
      notes.map((values, id) => ({ id, tags: values.map((v) => `p:${spell(v)}`) })),
      { by: "p", desc },
    ).map((n) => n.id),
  model: ({ notes, desc }) =>
    notes
      .map((values, id) => ({ id, first: values.toSorted((a, b) => compare(a, b, 1))[0] }))
      .toSorted((a, b) =>
        a.first && b.first
          ? compare(a.first, b.first, desc ? -1 : 1)
          : Number(!a.first) - Number(!b.first),
      )
      .map((n) => n.id),
});

law("readValue reads back what a date, number or amount was spelled from", {
  statement: "Spelling a value and reading it gives its type and value.",
  authority: "src/modules/properties/domain/properties.ts",
  limits: "Two currencies, amounts with two decimals.",
  inputs: value,
  check: (v) => {
    const read = readValue(spell(v));
    expect(read.type).toBe(v.type);
    if (read.type === "number" || read.type === "money")
      expect(Math.round(read.number * 100)).toBe(v.type === "date" ? Number.NaN : v.cents);
  },
});
