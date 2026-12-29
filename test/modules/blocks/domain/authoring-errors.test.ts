import { describe, expect, test } from "bun:test";

import { blockError, lineError } from "@/modules/blocks/domain/authoring-errors";
import { parseComponentBlock } from "@/modules/blocks/domain/components";
import { FormulaError, parseTotal } from "@/modules/formulas/domain/formula";

const reasons = (block: string, code: string) => {
  const parsed = parseComponentBlock(block, undefined, code);
  if (parsed.status !== "error") throw new Error("expected a block that doesn't read");
  return parsed.errors.map(blockError);
};

describe("a block that doesn't read", () => {
  test.each([
    ["pad-view", 'query = "x"\nlimit = 0', 'Invalid "limit": expected a positive integer (1–50).'],
    ["pad-view", "limit = 5", 'Needs "query" or "view".'],
    ["pad-form", 'into = "this"', 'Missing required field "field".'],
    ["pad-row", "", "Needs at least one [[items]] entry."],
    ["pad-row", '[[items]]\ntype = "pad-stat"', 'Item 1 is missing "label".'],
    ["pad-row", '[[items]]\ntype = "pad-row"', "Item 1: pad-row can't nest another pad-row."],
    [
      "pad-row",
      '[[items]]\ntype = "pad-stats"',
      'Item 1: a row can\'t hold "pad-stats". Did you mean "pad-stat"?',
    ],
    [
      "pad-row",
      '[[items]]\ntype = "calendar"',
      'Item 1: a row can\'t hold "calendar". There are: pad-view, pad-stat, pad-total, pad-progress, pad-history, pad-chart, pad-input.',
    ],
    [
      "pad-view",
      "query = #todo",
      'In TOML, # starts a comment — quote values containing # (for example, query = "#todo").',
    ],
  ])("%s says why: %j", (block, code, reason) => {
    expect(reasons(block, code)[0]).toBe(reason);
  });
});

test("a typed formula says its line and character, counted from 1", () => {
  try {
    parseTotal("Spent = 1 +");
    throw new Error("expected a formula that doesn't read");
  } catch (error) {
    expect(error).toBeInstanceOf(FormulaError);
    expect(lineError(1, error as FormulaError)).toBe(
      "Line 2, character 12: Expected a value but found the end",
    );
  }
});
