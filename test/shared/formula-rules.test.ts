import { describe, expect, test } from "bun:test";

import {
  compileNoteFormulas,
  type Context,
  evaluateFormula,
  evaluateNote,
  FormulaError,
  parseFormula,
  parseInput,
} from "@/shared/formula";
import { FORMULA_RULES } from "@/shared/formula-rules";
import { ptBR } from "@/shared/i18n";
import { ruled, wordRule } from "@/shared/rules";

const row = { id: "a", tags: ["amount:brl-10", "n:3", "when:2026-12-01", "word:hi"] };
const money = { id: "b", tags: ["x:brl-10"] };
const number = { id: "c", tags: ["x:3"] };

const run = (source: string, context: Partial<Context> = {}) =>
  evaluateFormula(parseFormula(source), { rows: [row], today: "2026-12-10", ...context });
/** `lines` compiled, and what the last of them comes to for one note. */
const perNote = (lines: string[], context: Partial<Context> = {}) => {
  const { formulas, map } = compileNoteFormulas(lines);
  return evaluateNote(formulas.at(-1)!.name, { rows: [], formulas: map, ...context }, row);
};

const failure = (work: () => unknown): FormulaError => {
  try {
    work();
  } catch (error) {
    if (error instanceof FormulaError) return error;
    throw error;
  }
  throw new Error("expected a FormulaError");
};

const lost = {
  changes: new Map(),
  targets: new Map([["Gone", { error: ruled("noteUntitled", "Gone") }]]),
};

/** What fails, the rule it breaks and the English that `pad`, MCP and direct callers read. */
const BROKEN: [rule: keyof typeof FORMULA_RULES, message: string, work: () => unknown][] = [
  ["formulaTooLarge", "The number is too large", () => run('money("brl", pow(10, 308) * 10)')],
  ["formulaDivisor", "The number is too small to divide by", () => run("brl 1 / pow(10, 0 - 300)")],
  ["formulaTextOpen", "The text is never closed", () => run('"a')],
  ["formulaEquals", "Use == to compare, or name a total with `Name = formula`", () => run("1 = 1")],
  ["formulaUnexpected", 'Unexpected "?"', () => run("1 ?")],
  ["formulaUnexpected", 'Unexpected "2"', () => run("1 2")],
  ["formulaExpected", 'Expected ")" but found "2"', () => run("(1 2)")],
  ["formulaExpected", 'Expected ")" but found ""', () => run('(1 "")')],
  ["formulaExpectedAtEnd", 'Expected ")" but found the end', () => run("(1")],
  ["formulaNoValue", 'Expected a value but found "*"', () => run("1 + * 2")],
  ["formulaNoValueAtEnd", "Expected a value but found the end", () => run("1 +")],
  ["formulaOption", 'sum() has no "by:" option', () => run('sum(by: "a")')],
  ["formulaMatch", "match: names a property, as text", () => run('total("#a", match: 1, count())')],
  ["formulaFunction", 'There is no function "avarage"', () => run("avarage(1)")],
  ["formulaArguments", "sum() takes 1 argument, not 2", () => run("sum(1, 2)")],
  ["formulaArguments", "if() takes 2 to 3 arguments, not 1", () => run("if(1)")],
  [
    "formulaTotalSearch",
    "total() starts with the search, written as text",
    () => run("total(a, count())"),
  ],
  [
    "formulaTakesProperty",
    "history_first() takes a property's name",
    () => run("max(history_first(1))"),
  ],
  [
    "formulaHistoryNote",
    "history() starts with the note, written as text",
    () => run('history(a, "b", count())'),
  ],
  [
    "formulaHistoryProperty",
    'history() names the property second, as text without ":"',
    () => run('history("a", b, count())'),
  ],
  ["formulaTooDeep", "The formula is nested too deeply", () => run("(".repeat(200_000))],
  [
    "formulaHistoryNested",
    "history() can't be inside total() or another history()",
    () => run('total("#a", history("a", "b", count()))'),
  ],
  [
    "formulaInAggregate",
    "history() can't be inside an aggregate",
    () => run('sum(history("a", "b", count()))'),
  ],
  ["formulaInAggregate", "whole() can't be inside an aggregate", () => run("sum(whole(1))")],
  [
    "formulaInHistory",
    "whole() can't be inside history()",
    () => run('history("a", "b", whole(count()))'),
  ],
  ["formulaAggregates", "sum() can't be inside another aggregate", () => run("sum(sum(a))")],
  [
    "formulaTotals",
    "total() can't be inside another total()",
    () => run('total("#a", total("#b", count()))'),
  ],
  [
    "formulaRunningNested",
    "running_sum() can't be inside an aggregate, whole(), total() or another running_sum()",
    () => run("sum(running_sum(a))"),
  ],
  [
    "formulaCurrencies",
    "Can't add brl to usd: currencies never convert",
    () => run("brl 1 + usd 1"),
  ],
  ["formulaOperands", "Can't use + with a number and money", () => run("1 + brl 1")],
  ["formulaOperands", "Can't use * with text and a condition", () => run('"a" * (1 == 1)')],
  [
    "formulaDivideMoney",
    "Dividing money needs one and the same currency on both sides",
    () => run("brl 1 / usd 1"),
  ],
  ["formulaCompareMoney", "Money is compared only within one currency", () => run("brl 1 < usd 1")],
  ["formulaCompare", "Can't compare a date with a number", () => run("today() < 1")],
  ["formulaNumber", "This needs a number", () => run('sqrt("a")')],
  ["formulaMixed", "sum() can't mix money and num", () => run("sum(x)", { rows: [money, number] })],
  ["formulaDates", "sum() doesn't add dates", () => run("sum(when)")],
  ["formulaDates", "running_sum() doesn't add dates", () => run("running_sum(when)")],
  [
    "formulaRunningMixed",
    "running_sum() can't mix numbers and money",
    () => run("running_sum(x)", { rows: [money, number] }),
  ],
  ["formulaNumberOrMoney", "abs() takes a number or money", () => run("abs(today())")],
  ["formulaNumberOrMoney", "round() takes a number or money", () => run("round(today(), 1)")],
  ["formulaNumberOrMoney", "number() takes a number or money", () => run("number(today())")],
  ["inputLine", "An input is `name | label | type | value`", () => parseInput("a")],
  [
    "inputName",
    "An input's name is letters, digits and _, not starting with a digit",
    () => parseInput("1 | a | number | 1"),
  ],
  [
    "inputType",
    "An input's type is number, money, date, text",
    () => parseInput("a | a | weight | 1"),
  ],
  ["inputValue", '"abc" is not a number', () => parseInput("a | a | number | abc")],
  ["inputValue", '"abc" is not money (usd 10)', () => parseInput("a | a | money | abc")],
  [
    "formulaManyNotes",
    "sum() reads many notes: a formula for each note can use it only inside total()",
    () => perNote(["a = sum(b)"]),
  ],
  [
    "formulaName",
    "Name a formula with one word: `days_left = days(today(), due)`",
    () => perNote(["a b = 1"]),
  ],
  [
    "formulaNameTaken",
    '"a" is already the name of an input or a formula',
    () => perNote(["a = 1", "a = 2"]),
  ],
  [
    "formulaLoop",
    "Formulas read each other in a loop: a → b → a",
    () => perNote(["a = b", "b = a"]),
  ],
  ["formulaUnknown", 'There is no formula "a"', () => evaluateNote("a", { rows: [] }, row)],
  [
    "formulaNeedsSort",
    "running_sum needs a sort. Sort this view by a property, such as date.",
    () => perNote(["a = running_sum(amount)"]),
  ],
  [
    "formulaRunningGroup",
    "running_sum needs time order: group by a month (month:<property>), not a prefix",
    () => run("running_sum(n)", { grouping: { by: "prefix", prefix: "a:" } }),
  ],
  [
    "formulaPerNote",
    '"n" is read note by note: use it inside sum(), avg(), min(), max() or count()',
    () => run("n"),
  ],
  [
    "formulaPerNoteCall",
    "history_first() is read note by note: use it inside sum(), avg(), min(), max() or count()",
    () => run("history_first(n)"),
  ],
  ["formulaNegate", "Can't negate text", () => run('-"a"')],
  [
    "formulaNeedsDay",
    "today() needs to know the day",
    () => evaluateFormula(parseFormula("today()"), { rows: [] }),
  ],
  [
    "formulaNeedsDay",
    "history_at() needs to know the day",
    () => perNote(['a = history_at(n, "-1d")']),
  ],
  [
    "formulaHistoryDay",
    'history_at() takes a date, "2026-12-31" or days from today "-365d"',
    () => perNote(['a = history_at(n, "soon")']),
  ],
  [
    "formulaPercent",
    "percent() takes two numbers or two amounts of one currency: write the second with its currency (brl 5000)",
    () => run("percent(brl 1, 5000)"),
  ],
  ["formulaCurrencyOf", "currency() takes money", () => run("currency(1)")],
  [
    "formulaOneCurrency",
    "number() takes money of one currency",
    () => run("number(sum(x))", { rows: [money, { id: "d", tags: ["x:usd-1"] }] }),
  ],
  ["formulaMoneyCode", "money() starts with a currency code, as text", () => run('money("zz", 1)')],
  ["formulaMoneyAmount", "money() takes a number for the amount", () => run('money("brl", "a")')],
  ["formulaDate", 'date() takes a day as text: date("2026-12-31")', () => run('date("soon")')],
  ["formulaTwoDates", "days() takes two dates", () => run("days(1, 2)")],
  ["formulaTwoTexts", "same() takes two texts", () => run("same(1, 2)")],
  [
    "formulaNext",
    "next() takes a date and a cycle as text (`monthly`, `2w`)",
    () => run("next(1, 2)"),
  ],
  [
    "formulaCycle",
    '"never" is not a cycle (daily, weekly, 3m…)',
    () => run('next(today(), "never")'),
  ],
  [
    "formulaTotalRunning",
    "total() can't read a formula that uses running_sum()",
    () => perNote(["b = running_sum(n)", 'a = total("#a", sum(b))']),
  ],
];

describe("a formula's error", () => {
  test.each(BROKEN)("%s: %s", (rule, message, work) => {
    const error = failure(work);
    expect([error.said.rule, error.message]).toEqual([rule, message]);
  });

  // A rule only the server applies has its test beside the server's refusals.
  test("has a failing line here for every rule", () => {
    const covered = new Set(BROKEN.map(([rule]) => rule));
    expect(Object.keys(FORMULA_RULES).filter((r) => !covered.has(r as "formulaDate"))).toEqual([
      "formulaSortRunning",
      "formulaHistoryThis",
    ]);
  });

  test("names the formula the fault is in, apart from the rule, so both read in one language", () => {
    const error = failure(() => perNote(["fees = -word", "most = fees + 1"]));
    expect(error.message).toBe("fees: Can't negate text");
    expect(error.said).toMatchObject({ rule: "formulaNegate", params: ["text"], within: ["fees"] });
    expect(wordRule(ptBR.rules, error.said)).toBe("fees: Não é possível negar um texto");
  });

  test("says the kinds of value in the reader's language", () => {
    const { said } = failure(() => run("today() + brl 1"));
    expect(wordRule(ptBR.rules, said)).toBe("Não é possível usar + com uma data e dinheiro");
  });

  test("passes on why a note named by history() wasn't found", () => {
    const error = failure(() => run('history("Gone", "x", count())', { history: lost }));
    expect(error.said.rule).toBe("noteUntitled");
  });
});
