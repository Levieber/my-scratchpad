import { describe, expect, test } from "bun:test";

import {
  compileNoteFormulas,
  type Context,
  evaluateFormula,
  evaluateNote,
  formatResult,
  parseFormula,
  runningNames,
} from "@/modules/formulas/domain/formula";

const row = (id: string, ...tags: string[]) => ({ id, tags });
const LEDGER = [
  row("a", "date:2026-09-05", "amount:brl100"),
  row("b", "date:2026-10-09", "amount:usd-18"),
  row("c", "date:2026-10-12", "amount:brl-30.10"),
  row("d", "date:2026-11-01"),
  row("e", "date:2026-11-14", "amount:usd50"),
];

const balances = (line: string, rows = LEDGER) => {
  const { map } = compileNoteFormulas([line]);
  const context: Context = { rows: [], formulas: map, ordered: rows };
  return rows.map((r) => formatResult(evaluateNote("balance", context, r), "en-US"));
};

describe("running_sum for each note", () => {
  test("each row shows the balance of its own currency, a row without a value shows them all", () => {
    expect(balances("balance = running_sum(amount)")).toEqual([
      "R$100.00",
      "-$18.00",
      "R$69.90",
      "R$69.90 · -$18.00",
      "$32.00",
    ]);
  });

  test("an opening balance adds to its own currency only", () => {
    expect(balances("balance = running_sum(amount, brl 5000)")).toEqual([
      "R$5,100.00",
      "-$18.00",
      "R$5,069.90",
      "R$5,069.90 · -$18.00",
      "$32.00",
    ]);
  });

  test("numbers accumulate, from a start that may be a number", () => {
    const rows = [row("a", "pages:10"), row("b", "pages:5")];
    expect(balances("balance = running_sum(pages, 100)", rows)).toEqual(["110", "115"]);
  });

  test("a number start can't join money", () => {
    expect(() => balances("balance = running_sum(amount, 5)")).toThrow(/mix/);
  });

  test("needs an order", () => {
    const { map } = compileNoteFormulas(["balance = running_sum(amount)"]);
    expect(() => evaluateNote("balance", { rows: [], formulas: map }, LEDGER[0]!)).toThrow(
      "running_sum needs a sort. Sort this view by a property, such as date.",
    );
  });
});

describe("running_sum in a total", () => {
  const month = { by: "month", property: "date" } as const;
  const total = (key: string | null | undefined, source = "running_sum(amount)") =>
    formatResult(
      evaluateFormula(parseFormula(source), {
        rows: LEDGER,
        all: LEDGER,
        grouping: month,
        ...(key !== undefined && { group: { by: month, key } }),
      }),
      "en-US",
    );

  test("a month group holds everything up to that month", () => {
    expect(total("2026-09")).toBe("R$100.00");
    expect(total("2026-10")).toBe("R$69.90 · -$18.00");
    expect(total("2026-11")).toBe("R$69.90 · $32.00");
    expect(total(undefined)).toBe("R$69.90 · $32.00");
  });

  test("notes without a date have no place in time", () => {
    expect(total(null)).toBe("—");
    const rows = [...LEDGER, row("f", "amount:brl1000")];
    const overall = evaluateFormula(parseFormula("running_sum(amount)"), {
      rows,
      all: rows,
      grouping: month,
    });
    expect(formatResult(overall, "en-US")).toBe("R$69.90 · $32.00");
  });

  test("without a grouping it is the start plus every value", () => {
    const value = evaluateFormula(parseFormula("running_sum(amount, brl 5000)"), { rows: LEDGER });
    expect(formatResult(value, "en-US")).toBe("R$5,069.90 · $32.00");
  });

  test("a grouping by prefix has no order", () => {
    expect(() =>
      evaluateFormula(parseFormula("running_sum(amount)"), {
        rows: LEDGER,
        grouping: { by: "prefix", prefix: "category:" },
      }),
    ).toThrow(/month/);
  });

  test("whole() still reads another search, as it did before", () => {
    expect(() => parseFormula('whole(total("#b", sum(limit)))')).not.toThrow();
  });

  test("another search can't read it through a formula", () => {
    const { map } = compileNoteFormulas(["balance = running_sum(amount)"]);
    expect(() =>
      evaluateFormula(parseFormula('total("#a", max(balance))'), {
        rows: LEDGER,
        formulas: map,
        ordered: LEDGER,
        searches: new Map([["#a", LEDGER]]),
      }),
    ).toThrow(/total\(\)/);
  });

  test("a sum that fails fails for every note, under iferror() too", () => {
    const rows = [row("a", "amount:5"), row("b", "amount:brl1"), row("c", "amount:brl1")];
    expect(balances("balance = iferror(running_sum(amount), 0)", rows)).toEqual(["0", "0", "0"]);
  });

  test("names the formulas that accumulate, through another too", () => {
    const lines = ["b = running_sum(amount)", "low = b < 0", "size = abs(amount)"];
    expect([...runningNames(lines)]).toEqual(["b", "low"]);
  });

  test.each([
    "sum(running_sum(amount))",
    "running_sum(sum(amount))",
    "running_sum(running_sum(amount))",
    "whole(running_sum(amount))",
    'total("#a", running_sum(amount))',
    "running_sum()",
  ])("%s does not read", (source) => {
    expect(() => parseFormula(source)).toThrow();
  });
});
