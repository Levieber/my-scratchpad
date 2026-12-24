import { expect, test } from "bun:test";

import type { BlockNode } from "@tanstack/markdown";
import { parseMarkdown } from "@tanstack/markdown/parser";
import { law } from "@test/laws";
import * as fc from "fast-check";

import { fencesIn } from "@/modules/blocks/domain/fences";

const read = (text: string) => fencesIn(text.split("\n"));

/** The code blocks the app shows, wherever they are nested. */
const shown = (blocks: readonly BlockNode[]): { lang: string; code: string }[] =>
  blocks.flatMap((block) => {
    if (block.type === "code") return [{ lang: block.lang ?? "", code: block.value }];
    if (block.type === "list") return block.items.flatMap((item) => shown(item.children));
    return "children" in block && block.type === "blockquote" ? shown(block.children) : [];
  });

test("a block left open in a quote ends with the quote", () => {
  const [first, second] = read("> ```pad-stat\n> a = 1\n\nText\n\n```pad-view\nb = 2\n```");
  expect(first).toMatchObject({ code: "a = 1", end: 2 });
  expect(second).toMatchObject({ from: 5, to: 7, end: 8, lang: "pad-view" });
});

test("a text with Windows line endings has the same blocks", () => {
  expect(read("```pad-stat\r\na = 1\r\n```\r\nText")).toMatchObject([{ lang: "pad-stat", end: 3 }]);
});

test("quote marks inside a block that isn't in a quote are its text", () => {
  expect(read("```text\n> ```\n```")).toMatchObject([{ code: "> ```", end: 3 }]);
});

const line = fc.constantFrom("a = 1", "  b = 2", "# c", "[[items]]", "");
const block = fc.record({
  prefix: fc.constantFrom("", "> ", "> > ", "- ", "1. ", "> - "),
  lang: fc.constantFrom("pad-stat", "pad-view", "text"),
  lines: fc
    .array(line, { minLength: 1, maxLength: 4 })
    .map((lines) => ["x = 0", ...lines, "y = 0"]),
});

law("the blocks of a text", {
  statement: "Reading a text by its lines finds the code blocks the app shows, with the same code.",
  authority:
    "src/modules/blocks/domain/fences.ts: one reading for all that looks for component blocks",
  limits: "Closed blocks between plain lines, nested in the quotes and lists people write",
  inputs: fc.array(block, { maxLength: 4 }).map((blocks) =>
    blocks
      .map(({ prefix, lang, lines }) => {
        const under = prefix.replace(/-|1\./, (m) => " ".repeat(m.length));
        return [`${prefix}\`\`\`${lang}`, ...[...lines, "```"].map((l) => under + l)].join("\n");
      })
      .join("\n\ntext\n\n"),
  ),
  run: (text) => read(text).map(({ lang, code }) => ({ lang, code })),
  model: (text) => shown(parseMarkdown(text).children),
});
