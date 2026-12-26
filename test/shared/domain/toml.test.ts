import { describe, expect, test } from "bun:test";

import { parseToml, readToml } from "@/shared/domain/toml";

describe("parseToml", () => {
  test("parses tables, arrays of tables, primitives and comments", () => {
    const parsed = parseToml(`
      # Leading comment
      query = "#launch #status:doing" # inline comment
      limit = 10
      columns = ["todo", "doing", "done"]

      [groups.doing]
      limit = 2

      [[items]]
      type = "pad-stat"
      label = "Open"
      query = "#todo"
    `);
    expect(parsed).toEqual({
      ok: true,
      value: {
        query: "#launch #status:doing",
        limit: 10,
        columns: ["todo", "doing", "done"],
        groups: { doing: { limit: 2 } },
        items: [{ type: "pad-stat", label: "Open", query: "#todo" }],
      },
    });
  });

  test("reports syntax errors with line and flags unquoted # values", () => {
    const hashValue = parseToml('label = "Open tasks"\nquery = #launch #status:todo');
    expect(hashValue.ok).toBe(false);
    if (!hashValue.ok) {
      expect(hashValue.error.line).toBe(2);
      expect(hashValue.error.unquotedHash).toBe(true);
      expect(hashValue.error.message.length).toBeGreaterThan(0);
    }

    const hashMidBlock = parseToml('label = "Open tasks"\nquery = #launch\nlimit = 5');
    expect(hashMidBlock.ok).toBe(false);
    if (!hashMidBlock.ok) {
      expect(hashMidBlock.error.line).toBe(2);
      expect(hashMidBlock.error.unquotedHash).toBe(true);
    }

    const v1Style = parseToml("query: #launch");
    expect(v1Style.ok).toBe(false);
    if (!v1Style.ok) {
      expect(v1Style.error.line).toBe(1);
      expect(v1Style.error.unquotedHash).toBe(true);
    }

    const unclosed = parseToml('label = "unclosed');
    expect(unclosed.ok).toBe(false);
    if (!unclosed.ok) {
      expect(unclosed.error.line).toBe(1);
      expect(unclosed.error.unquotedHash).toBeFalsy();
    }
  });

  test("rejects unsafe prototype keys", () => {
    const unsafe = parseToml('__proto__ = "bad"');
    expect(unsafe.ok).toBe(false);
  });
});

test("readToml gives the document, and says where one that can't be read is wrong", () => {
  expect(readToml('name = "a"')).toEqual({ name: "a" });
  expect(() => readToml('name = "a"\nlimit =')).toThrow(/line 2/);
});
