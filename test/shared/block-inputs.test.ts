import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { setInputValue } from "@/shared/block-inputs";
import { componentsInBody, inputsIn } from "@/shared/components";

const body = [
  "# Budget",
  "",
  "```pad-input",
  'name = "usd_brl"',
  'label = "USD → BRL"',
  'type = "number"',
  'value = "5.40"',
  "```",
  "",
  "```pad-view v2",
  'query = "#bill"',
  "inputs = [\"limit | Limit | money | usd 10\", 'note | Note | text | hi']",
  "```",
  "",
  "```text",
  'value = "untouched"',
  "```",
].join("\n");

describe("setInputValue", () => {
  test("rewrites a pad-input block's value and nothing else", () => {
    const next = setInputValue(body, "usd_brl", "6")!;
    expect(next).toContain('value = "6"');
    expect(next.replace('value = "6"', 'value = "5.40"')).toBe(body);
    expect(inputsIn(componentsInBody(next))[0]?.value).toBe("6");
  });

  test("rewrites the value in a pad-view block's inputs line", () => {
    const next = setInputValue(body, "limit", "usd 25.50")!;
    expect(next).toContain('"limit | Limit | money | usd 25.50"');
    expect(next).toContain("'note | Note | text | hi'");
  });

  test("keeps a literal-quoted line literal, and quotes a basic one safely", () => {
    expect(setInputValue(body, "note", "bye")).toContain("'note | Note | text | bye'");
    expect(setInputValue(body, "note", "it's")).toBeNull();
    const quoted = setInputValue(body, "limit", 'a"b')!;
    expect(quoted).toContain('"limit | Limit | money | a\\"b"');
  });

  test("an input no block declares, or one in plain code, is left alone", () => {
    expect(setInputValue(body, "missing", "1")).toBeNull();
    expect(setInputValue('```text\nname = "x"\n```', "x", "1")).toBeNull();
  });

  test("adds a value line to a pad-input block that has none", () => {
    const bare = ["```pad-input", 'name = "n"', 'type = "text"', "```"].join("\n");
    const next = setInputValue(bare, "n", "hello")!;
    expect(inputsIn(componentsInBody(next))[0]?.value).toBe("hello");
  });
});

const wordy = fc.string({
  unit: fc.constantFrom("a", "b", " ", "X", "9", "_", "-", ".", "|", '"', "\\", "'", "#", "=", ":"),
  maxLength: 20,
});

law("a rewritten input reads back, and nothing else of the note moves", {
  statement:
    "After setInputValue the declared input has the new value (trimmed) and every other line of the note is as it was, whichever block declares it.",
  authority: "docs/formulas.md (pad-input)",
  limits:
    "Text inputs of a pad-input block, and of a basic- or literal-quoted line of a pad-view block; values of up to 20 characters from a small alphabet that includes quotes, backslash and `|`.",
  inputs: fc.record({ value: wordy, where: fc.constantFrom("pad-input", "basic", "literal") }),
  runs: 300,
  check: ({ value, where }) => {
    const block =
      where === "pad-input"
        ? ["```pad-input", 'name = "n"', 'type = "text"', 'value = "old"', "```"]
        : [
            "```pad-view v2",
            'query = "#x"',
            where === "basic"
              ? 'inputs = ["n | N | text | old"]'
              : "inputs = ['n | N | text | old']",
            "```",
          ];
    const before = ["intro", "", ...block, "", "outro"].join("\n");
    const after = setInputValue(before, "n", value);
    if (after === null) {
      // Refused only where no quoting could say it: a literal string can't hold a quote.
      expect(where === "literal" && value.includes("'")).toBe(true);
      return;
    }
    const changed = after
      .split("\n")
      .flatMap((line, i) => (line !== before.split("\n")[i] ? [i] : []));
    expect(after.split("\n")).toHaveLength(before.split("\n").length);
    expect(changed).toHaveLength(1);
    const read = inputsIn(componentsInBody(after).filter(Boolean));
    const views = componentsInBody(after).flatMap((c) =>
      c.type === "pad-view" ? (c.data.inputs ?? []) : [],
    );
    const got =
      where === "pad-input" ? read[0]?.value : views[0]?.split("|").slice(3).join("|").trim();
    expect(got).toBe(value.trim());
  },
});
