import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { setInputValue } from "@/modules/blocks/domain/block-inputs";
import { componentsInBody, inputsIn } from "@/modules/blocks/domain/components";

const body = [
  "# Budget",
  "",
  "```pad-input",
  'name = "usd_brl"',
  'label = "USD → BRL"',
  'kind = "number"',
  'value = "5.40"',
  "```",
  "",
  "```pad-view v2",
  'query = "#bill"',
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

  test("rewrites an input that is an item of a pad-row, and only that one", () => {
    const row = [
      "```pad-row",
      "[[items]]",
      'type = "pad-input"',
      'name = "a"',
      'kind = "text"',
      'value = "1"',
      "",
      "[[items]]",
      'type = "pad-input"',
      'name = "b"',
      'kind = "text"',
      "```",
    ].join("\n");
    expect(setInputValue(row, "a", "2")).toContain('kind = "text"\nvalue = "2"');
    const next = setInputValue(row, "b", "x")!;
    expect(next).toContain('value = "1"');
    expect(next.endsWith('value = "x"\n```')).toBe(true);
  });

  test("quotes a value safely, and refuses one on several lines", () => {
    expect(setInputValue(body, "usd_brl", 'a"b')).toContain('value = "a\\"b"');
    expect(setInputValue(body, "usd_brl", "a\nb")).toBeNull();
  });

  test("an input no block declares, or one in plain code, is left alone", () => {
    expect(setInputValue(body, "missing", "1")).toBeNull();
    expect(setInputValue('```text\nname = "x"\n```', "x", "1")).toBeNull();
  });

  test("adds a value line to a pad-input block that has none", () => {
    const bare = ["```pad-input", 'name = "n"', 'kind = "text"', "```"].join("\n");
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
    "After setInputValue the declared input has the new value (trimmed) and every other line of the note is as it was, whether the input is a block of its own or an item of a row.",
  authority: "src/modules/docs/server/manual/en/formulas.md (pad-input)",
  limits:
    "Text inputs; values of up to 20 characters from a small alphabet that includes quotes, backslash and `|`.",
  inputs: fc.record({ value: wordy, where: fc.constantFrom("block", "row") }),
  runs: 300,
  check: ({ value, where }) => {
    const block =
      where === "block"
        ? ["```pad-input", 'name = "n"', 'kind = "text"', 'value = "old"', "```"]
        : [
            "```pad-row",
            "[[items]]",
            'type = "pad-input"',
            'name = "n"',
            'kind = "text"',
            'value = "old"',
            "```",
          ];
    const before = ["intro", "", ...block, "", "outro"].join("\n");
    const after = setInputValue(before, "n", value)!;
    const was = before.split("\n");
    const now = after.split("\n");
    expect(now).toHaveLength(was.length);
    expect(now.flatMap((line, i) => (line !== was[i] ? [i] : []))).toHaveLength(1);
    expect(inputsIn(componentsInBody(after))[0]?.value).toBe(value.trim());
  },
});
