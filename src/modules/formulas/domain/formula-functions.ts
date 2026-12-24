// The formula functions, as documentation shows them. Keyed by the functions there are, so a new
// one doesn't compile until it is explained; test/modules/formulas/domain/formula-functions.test.ts runs the examples.
import type { FunctionName } from "./formula";

type FunctionDoc = {
  /** How it is written, one for each shape it takes. */
  readonly forms: readonly [string, ...string[]];
  readonly meaning: string;
  /** A formula using it: a total's, or a note's when it reads one note. */
  readonly example: string;
};

export const FUNCTION_DOCS: Record<FunctionName, FunctionDoc> = {
  sum: {
    forms: ["sum(x)"],
    meaning: "the sum of `x` over the notes (0 when none), one for each currency",
    example: "sum(amount)",
  },
  avg: {
    forms: ["avg(x)"],
    meaning: "the average; nothing when there are no notes",
    example: "avg(rating)",
  },
  min: {
    forms: ["min(x)"],
    meaning: "the least number, date, or money of one currency",
    example: "min(due)",
  },
  max: {
    forms: ["max(x)"],
    meaning: "the greatest number, date, or money of one currency",
    example: "max(pages)",
  },
  count: {
    forms: ["count()", "count(c)"],
    meaning: "how many notes there are, or how many meet the condition `c`",
    example: 'count(status == "done")',
  },
  round: {
    forms: ["round(x, n)"],
    meaning: "`x` to `n` decimals",
    example: "round(avg(amount), 2)",
  },
  abs: { forms: ["abs(x)"], meaning: "`x` without its sign", example: "abs(sum(amount))" },
  percent: {
    forms: ["percent(a, b)"],
    meaning: "`a` as a percentage of `b`; with money, both need a currency",
    example: 'percent(count(status == "done"), count())',
  },
  if: {
    forms: ["if(c, a)", "if(c, a, b)"],
    meaning: "`a` where `c` holds, else `b`, or nothing without `b`",
    example: "sum(if(amount < brl 0, amount))",
  },
  whole: {
    forms: ["whole(x)"],
    meaning: "`x` over every note of the search, whichever group it is in",
    example: "percent(sum(amount), whole(sum(amount)))",
  },
  total: {
    forms: ['total("q", x)', 'total("q", x, match: "p")'],
    meaning:
      "`x` over another search `q`; with `match`, only its notes whose property `p` equals the group's (or, in a note's formula, the note's)",
    example: 'total("#budget", sum(limit), match: "category")',
  },
  currency: {
    forms: ["currency(m)"],
    meaning: "the currency code of money, as text",
    example: 'if(currency(amount) == "usd", amount)',
  },
  number: {
    forms: ["number(m)"],
    meaning: "money as a plain number; a number stays as it is",
    example: "number(amount) * 2",
  },
  money: {
    forms: ['money("brl", n)'],
    meaning: "the number `n` as money of that currency",
    example: 'money("brl", number(amount) * 5.4)',
  },
  today: { forms: ["today()"], meaning: "the day it is", example: "today() - 30" },
  date: {
    forms: ['date("2026-12-31")'],
    meaning: "a day written as text",
    example: 'days(today(), date("2026-12-31"))',
  },
  days: {
    forms: ["days(a, b)"],
    meaning: "the days from `a` to `b`, negative when `b` is earlier",
    example: "days(today(), due)",
  },
  months: {
    forms: ["months(a, b)"],
    meaning: "the whole months from `a` to `b`",
    example: "months(start, today())",
  },
  sqrt: {
    forms: ["sqrt(x)"],
    meaning: "the square root; nothing for a negative number",
    example: "sqrt(area)",
  },
  pow: { forms: ["pow(x, n)"], meaning: "`x` to the power `n`", example: "pow(1.01, 12)" },
  iferror: {
    forms: ["iferror(x, other)"],
    meaning: "`x`, or `other` when `x` can't be calculated",
    example: "iferror(amount + usd 1, amount)",
  },
  periods: {
    forms: ["periods(rate, start, goal)"],
    meaning: "how many periods growing at `rate` (`0.05` is 5%) take `start` to `goal`",
    example: "periods(0.05, 1000, 2000)",
  },
  contains: {
    forms: ["contains(a, b)"],
    meaning: "whether the text `a` has `b` in it, ignoring case",
    example: 'contains(store, "market")',
  },
  same: {
    forms: ["same(a, b)"],
    meaning: "whether two texts are equal, ignoring case",
    example: 'same(store, "Market")',
  },
  next: {
    forms: ['next(date, "monthly")'],
    meaning:
      "the first date from today on in a series that starts on `date`: `daily`, `weekly`, `monthly`, `yearly`, or a number and a unit (`3d`, `2w`, `6m`, `2y`)",
    example: 'next(start, "monthly")',
  },
  running_sum: {
    forms: ["running_sum(x)", "running_sum(x, start)"],
    meaning: "the sum of `x` up to here, in order, from `start`: a balance",
    example: "running_sum(amount, brl 100)",
  },
  history_first: {
    forms: ["history_first(p)"],
    meaning: "the first value the property `p` was given",
    example: "history_first(amount)",
  },
  history_prev: {
    forms: ["history_prev(p)"],
    meaning: "the last value of `p` that differs from the one it has",
    example: "history_prev(amount)",
  },
  history_at: {
    forms: ["history_at(p, date)"],
    meaning: 'the value of `p` at the end of a day: a date, or days from today (`"-365d"`)',
    example: 'history_at(amount, "-365d")',
  },
  history_count: {
    forms: ["history_count(p)"],
    meaning: "how many times `p` was given a value",
    example: "history_count(amount)",
  },
  history_distinct: {
    forms: ["history_distinct(p)"],
    meaning: "how many different values `p` has had",
    example: "history_distinct(amount)",
  },
  history: {
    forms: ['history("note", "p", x)'],
    meaning:
      "`x` over the changes of one note's property, each with `value`, `delta` and `date`; the note is an id, a title, or `this`",
    example: 'history("Rent", "amount", max(value))',
  },
};
