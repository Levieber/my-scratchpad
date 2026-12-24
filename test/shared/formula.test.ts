import { describe, expect, test } from "bun:test";

import {
  type Context,
  compileNoteFormulas,
  evaluateFormula,
  evaluateNote,
  inferInput,
  parseInput,
  FormulaError,
  formatResult,
  groupRows,
  parseFormula,
  parseGroup,
  parseTotal,
  printFormula,
  searchesOf,
} from "@/modules/formulas/domain/formula";

const notes = (...lists: string[][]) => lists.map((tags) => ({ tags }));
const run = (source: string, rows: { tags: string[] }[], extra: Partial<Context> = {}) =>
  evaluateFormula(parseFormula(source), { rows, ...extra });
const fail = (source: string, rows: { tags: string[] }[] = []) => {
  try {
    run(source, rows);
  } catch (error) {
    if (error instanceof FormulaError) return error;
    throw error;
  }
  throw new Error("expected a FormulaError");
};

const bills = notes(["amount:brl-42.50"], ["amount:brl-7.50"], ["amount:usd35"], ["x"]);

describe("aggregates", () => {
  test("sum, count, avg, min, max over numbers", () => {
    const rows = notes(["n:1"], ["n:2"], ["n:6"], ["other"]);
    expect(run("sum(n)", rows)).toEqual({ type: "number", number: 9 });
    expect(run("count()", rows)).toEqual({ type: "number", number: 4 });
    expect(run("avg(n)", rows)).toEqual({ type: "number", number: 3 });
    expect(run("min(n)", rows)).toEqual({ type: "number", number: 1 });
    expect(run("max(n)", rows)).toEqual({ type: "number", number: 6 });
  });

  test("money keeps its currency: one figure per currency", () => {
    expect(run("sum(amount)", bills)).toEqual({
      type: "money",
      amounts: [
        { currency: "brl", amount: "-50.00" },
        { currency: "usd", amount: "35.00" },
      ],
    });
    expect(formatResult(run("sum(amount)", bills), "pt-BR")).toContain(" · ");
  });

  test("money sums are exact", () => {
    const rows = notes(["a:brl-0.10"], ["a:brl-0.20"]);
    expect(run("sum(a)", rows)).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "-0.30" }],
    });
  });

  test("currencies follow their minor units", () => {
    expect(run("sum(a)", notes(["a:jpy-100"], ["a:jpy-5"]))).toEqual({
      type: "money",
      amounts: [{ currency: "jpy", amount: "-105" }],
    });
    expect(run("sum(a)", notes(["a:kwd-1.5"]))).toEqual({
      type: "money",
      amounts: [{ currency: "kwd", amount: "-1.500" }],
    });
  });

  test("abs, round, and averages of money", () => {
    expect(run("abs(sum(amount))", notes(["amount:brl-10"], ["amount:brl-5.55"]))).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "15.55" }],
    });
    expect(run("round(avg(amount), 0)", notes(["amount:brl-10"], ["amount:brl-5"]))).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "-8.00" }],
    });
  });

  test("an empty sum is zero and an empty average is nothing", () => {
    expect(run("sum(n)", [])).toEqual({ type: "number", number: 0 });
    expect(run("avg(n)", [])).toEqual({ type: "none" });
  });

  test("dates: min, max and differences", () => {
    const rows = notes(["d:2026-01-05"], ["d:2026-03-01"]);
    expect(run("max(d)", rows)).toEqual({ type: "date", date: "2026-03-01" });
    expect(run("max(d) - min(d)", rows)).toEqual({ type: "number", number: 55 });
  });

  test("if filters inside an aggregate", () => {
    expect(
      run("sum(if(amount < brl 0, amount))", notes(["amount:brl-5"], ["amount:brl2"])),
    ).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "-5.00" }],
    });
    expect(run("count(n > 1)", notes(["n:1"], ["n:2"], ["n:3"]))).toEqual({
      type: "number",
      number: 2,
    });
  });
});

describe("arithmetic", () => {
  test("operators, precedence and parentheses", () => {
    expect(run("1 + 2 * 3", [])).toEqual({ type: "number", number: 7 });
    expect(run("(1 + 2) * 3", [])).toEqual({ type: "number", number: 9 });
    expect(run("-2 + 5", [])).toEqual({ type: "number", number: 3 });
  });

  test("money literal, multiplication by a number and a ratio of two amounts", () => {
    expect(run("brl 10 * 3", [])).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "30.00" }],
    });
    expect(run("brl 10 / brl 4", [])).toEqual({ type: "number", number: 2.5 });
  });

  test("adding two currencies is an error, never a conversion", () => {
    expect(fail("brl 1 + usd 1").message).toContain("never convert");
  });

  test("a share of a total", () => {
    const rows = notes(["c:a", "amount:brl-25"], ["c:b", "amount:brl-75"]);
    expect(
      run("percent(sum(amount), whole(sum(amount)))", rows.slice(0, 1), { all: rows }),
    ).toEqual({ type: "number", number: 25 });
  });

  test("nothing counted yet is 0% of a sum of money, not an error", () => {
    expect(run("percent(sum(n), brl 5000)", notes(["x"]))).toEqual({ type: "number", number: 0 });
  });

  test("a share of money by a plain number is an error that names the fix", () => {
    expect(() => run("percent(sum(amount), 5000)", notes(["amount:brl-5"]))).toThrow(
      "write the second with its currency",
    );
  });

  test("zero adds to money as the identity: an empty sum plus an amount", () => {
    expect(run("sum(n) + sum(amount)", notes(["amount:brl-5"]))).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "-5.00" }],
    });
    expect(fail("1 + brl 1").message).toContain("Can't use +");
  });

  test("money divides exactly, however large", () => {
    expect(run("sum(amount) / 3", notes(["amount:brl3000000000"]))).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "1000000000.00" }],
    });
  });

  test("an average counts each currency's own notes", () => {
    expect(run("avg(amount)", notes(["amount:brl10"], ["amount:usd20"]))).toEqual({
      type: "money",
      amounts: [
        { currency: "brl", amount: "10.00" },
        { currency: "usd", amount: "20.00" },
      ],
    });
  });

  test("comparisons of conditions compare their truth", () => {
    expect(run("if((1 > 0) == (2 > 3), 1, 2)", [])).toEqual({ type: "number", number: 2 });
    expect(run("if((1 > 0) == (2 > 1), 1, 2)", [])).toEqual({ type: "number", number: 1 });
  });

  test("dividing by zero is nothing", () => {
    expect(run("1 / 0", [])).toEqual({ type: "none" });
  });
});

describe("errors", () => {
  test("carry a position and a message", () => {
    const error = fail("sum(amount) + ");
    expect(error.position).toBe(14);
    expect(error.message).toContain("Expected a value");
    expect(fail("nope(1)").span).toEqual({ start: 0, end: 4 });
    expect(fail("sum(amount, 2)").message).toContain("takes 1 argument");
  });

  test("a bare property needs an aggregate", () => {
    expect(fail("amount").message).toContain("sum()");
  });

  test("aggregates don't nest, and neither do totals", () => {
    expect(fail("sum(sum(a))").message).toContain("inside another aggregate");
    expect(fail('total("#x", total("#y", count()))').message).toContain("another total()");
  });

  test("a named total reports positions in its own line", () => {
    expect(parseTotal("Spent = abs(sum(amount))").name).toBe("Spent");
    expect(parseTotal("count()").name).toBe("count()");
    try {
      parseTotal("Spent = sum(");
    } catch (error) {
      expect((error as FormulaError).position).toBe(12);
    }
  });
});

describe("cross-search totals", () => {
  const limits = notes(["category:food", "limit:brl100"], ["category:fun", "limit:brl50"]);
  test("match binds the secondary search to the group's value", () => {
    const spend = notes(["category:food", "amount:brl-30"], ["category:fun", "amount:brl-5"]);
    const groups = groupRows(spend, parseGroup("category:")!);
    const expr = parseFormula('total("#limit", sum(limit), match: "category") + sum(amount)');
    expect(searchesOf(expr)).toEqual(["#limit"]);
    const food = groups.find((g) => g.key === "food")!;
    expect(
      evaluateFormula(expr, {
        rows: food.rows,
        searches: new Map([["#limit", limits]]),
        group: { by: parseGroup("category:")!, key: "food" },
      }),
    ).toEqual({ type: "money", amounts: [{ currency: "brl", amount: "70.00" }] });
  });
});

describe("groups", () => {
  test("months newest first, then the notes without a date", () => {
    const rows = notes(["date:2026-01-03"], ["date:2026-03-09"], ["date:2026-03-10"], ["x"]);
    const groups = groupRows(rows, parseGroup("month:date")!);
    expect(groups.map((g) => [g.key, g.rows.length])).toEqual([
      ["2026-03", 2],
      ["2026-01", 1],
      [null, 1],
    ]);
  });

  test("a prefix is a group per value", () => {
    expect(parseGroup("category:")).toEqual({ by: "prefix", prefix: "category:" });
    expect(parseGroup("nonsense")).toBeNull();
  });
});

describe("printing", () => {
  test("reads back as the same formula", () => {
    for (const source of [
      "abs(sum(amount)) / (count() + 1)",
      '-sum(a) - total("#b c", avg(`due-date`), match: "category")',
      "if(x >= 2, brl 1.50 * 2, 0)",
    ])
      expect(printFormula(parseFormula(printFormula(parseFormula(source))))).toBe(
        printFormula(parseFormula(source)),
      );
  });
});

describe("inputs, today and the functions of version 2", () => {
  const withInputs = (
    source: string,
    inputs: NonNullable<Context["inputs"]>,
    today = "2026-12-15",
  ) => evaluateFormula(parseFormula(source), { rows: [], inputs, today });

  test("an input is read like a property, outside any note", () => {
    const rate = { usd_brl: { type: "number" as const, value: "5.40" } };
    expect(withInputs("usd_brl * 2", rate)).toEqual({ type: "number", number: 10.8 });
    expect(withInputs('money("brl", usd_brl)', rate)).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "5.40" }],
    });
  });

  test("an input is typed: money, dates and text", () => {
    expect(inferInput("usd 10")).toEqual({ type: "money", value: "usd 10" });
    expect(inferInput("2026-12-31")).toEqual({ type: "date", value: "2026-12-31" });
    expect(inferInput("5.4")).toEqual({ type: "number", value: "5.4" });
    expect(inferInput("hello")).toEqual({ type: "text", value: "hello" });
    expect(withInputs("limit * 2", { limit: { type: "money", value: "usd 10.50" } })).toEqual({
      type: "money",
      amounts: [{ currency: "usd", amount: "21.00" }],
    });
  });

  test("an input line reads and says what is wrong", () => {
    expect(parseInput("usd_brl | USD → BRL | number | 5.40")).toEqual({
      name: "usd_brl",
      label: "USD → BRL",
      type: "number",
      value: "5.40",
    });
    expect(() => parseInput("x | X | number | abc")).toThrow(FormulaError);
    expect(() => parseInput("x | X | weight | 1")).toThrow(FormulaError);
    expect(() => parseInput("x y | X | number | 1")).toThrow(FormulaError);
  });

  test("today, days and months", () => {
    expect(withInputs("today()", {})).toEqual({ type: "date", date: "2026-12-15" });
    expect(withInputs('days(today(), date("2026-12-31"))', {})).toEqual({
      type: "number",
      number: 16,
    });
    expect(withInputs('days(date("2026-12-31"), today())', {})).toEqual({
      type: "number",
      number: -16,
    });
    expect(withInputs('months(date("2026-01-31"), date("2026-03-30"))', {})).toEqual({
      type: "number",
      number: 1,
    });
    expect(withInputs('months(date("2026-03-31"), date("2026-01-31"))', {})).toEqual({
      type: "number",
      number: -2,
    });
    expect(() => run("today()", [])).toThrow(FormulaError);
  });

  test("currency, number and money", () => {
    const rows = notes(["amount:usd35.50"]);
    expect(run("sum(currency(amount))", rows)).toEqual({ type: "number", number: 0 });
    expect(run('max(if(currency(amount) == "usd", number(amount)))', rows)).toEqual({
      type: "number",
      number: 35.5,
    });
    expect(run('money("jpy", 1200.4)', [])).toEqual({
      type: "money",
      amounts: [{ currency: "jpy", amount: "1200" }],
    });
  });

  test("roots, powers, a fallback, periods, text and the next date", () => {
    expect(run("sqrt(16)", [])).toEqual({ type: "number", number: 4 });
    expect(run("sqrt(-1)", [])).toEqual({ type: "none" });
    expect(run("pow(2, 10)", [])).toEqual({ type: "number", number: 1024 });
    expect(run("iferror(brl 1 + usd 1, 0)", [])).toEqual({ type: "number", number: 0 });
    expect(run("iferror(2, 0)", [])).toEqual({ type: "number", number: 2 });
    // 1000 at 10% a period passes 2000 in 8 periods.
    expect(run("periods(0.1, 1000, 2000)", [])).toEqual({ type: "number", number: 8 });
    expect(run("periods(0, 1000, 2000)", [])).toEqual({ type: "none" });
    expect(run('same("Rent", "rent")', [])).toEqual({ type: "text", text: "true" });
    expect(run('contains("Monthly rent", "RENT")', [])).toEqual({ type: "text", text: "true" });
    expect(
      evaluateFormula(parseFormula('next(date("2026-01-31"), "monthly")'), {
        rows: [],
        today: "2026-12-15",
      }),
    ).toEqual({ type: "date", date: "2026-12-31" });
  });
});

describe("a formula for each note", () => {
  const compile = (lines: string[], inputs: string[] = []) => compileNoteFormulas(lines, inputs);

  test("reads properties, inputs and the formulas before it, per note", () => {
    const { map } = compile(
      [
        'amount_brl = if(currency(amount) == "usd", money("brl", number(amount) * usd_brl), amount)',
        "double = amount_brl * 2",
      ],
      ["usd_brl"],
    );
    const context: Context = {
      rows: [],
      formulas: map,
      inputs: { usd_brl: { type: "number", value: "5" } },
    };
    expect(evaluateNote("double", context, { tags: ["amount:usd10"] })).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "100.00" }],
    });
    expect(evaluateNote("amount_brl", context, { tags: ["amount:brl3"] })).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "3.00" }],
    });
  });

  test("totals aggregate them", () => {
    const { map } = compile(["days_left = days(today(), due)"]);
    const rows = notes(["due:2026-12-20"], ["due:2026-12-25"]);
    const result = evaluateFormula(parseFormula("sum(days_left)"), {
      rows,
      formulas: map,
      today: "2026-12-15",
    });
    expect(result).toEqual({ type: "number", number: 15 });
  });

  test("a loop is an error that names it, and so is itself", () => {
    expect(() => compile(["a = b + 1", "b = c + 1", "c = a + 1"])).toThrow(/a → b → c → a/);
    expect(() => compile(["a = a + 1"])).toThrow(/a → a/);
  });

  test("a name is one word, used once, and not an input's", () => {
    expect(() => compile(["a + 1"])).toThrow(FormulaError);
    expect(() => compile(["Days left = 1"])).toThrow(FormulaError);
    expect(() => compile(["a = 1", "a = 2"])).toThrow(/already/);
    expect(() => compile(["rate = 1"], ["rate"])).toThrow(/already/);
  });

  test("it can't aggregate notes, except through total()", () => {
    expect(() => compile(["a = sum(amount)"])).toThrow(/total\(\)/);
    expect(() => compile(['a = total("#budget", sum(limit), match: "category")'])).not.toThrow();
  });

  test("total(…, match:) matches the note's own property", () => {
    const { map } = compile([
      'limit_left = total("#budget", sum(limit), match: "category") + number(amount)',
    ]);
    const budget = notes(["limit:100", "category:food"], ["limit:50", "category:fun"]);
    const context: Context = {
      rows: [],
      formulas: map,
      searches: new Map([["#budget", budget]]),
    };
    expect(evaluateNote("limit_left", context, { tags: ["category:food", "amount:-30"] })).toEqual({
      type: "number",
      number: 70,
    });
  });
});
