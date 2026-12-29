import { expect } from "bun:test";

// What a visitor is given of a note's body (src/modules/sharing/server/shared-body.ts), as a law: the
// searches in its component blocks are the owner's, however the note is written.
import type { BlockNode } from "@tanstack/markdown";
import { parseMarkdown } from "@tanstack/markdown/parser";
import { law } from "@test/laws";
import * as fc from "fast-check";

import { asPageReads, taskTextAsText } from "@/modules/notes/domain/task-text";
import { withPlaceholders } from "@/modules/sharing/server/shared-body";

const BEFORE = [
  "",
  "",
  "    ",
  "\t",
  "  ",
  "- ",
  "- ",
  "-\t",
  "1. ",
  "- [ ] ",
  "[^1]: ",
  "  [^1]: ",
  "> ",
];
const TEXT = [
  "SEARCH",
  "SEARCH",
  "SEARCH",
  "```pad-stat",
  "```pad-stat",
  "~~~pad-view",
  "```",
  "```",
  "~~~",
  "````md",
  "````",
  "a[^1]",
  "- b",
  "",
  "",
  "---",
  "[r]: /u",
];

/** The code of every component block that a reader finds. */
const searchesIn = (blocks: readonly BlockNode[]): string[] =>
  blocks.flatMap((block) => {
    if (block.type === "code")
      return /^pad-(?:stat|view)$/.test(block.lang ?? "") ? [block.value] : [];
    if (block.type === "list" || block.type === "footnotes")
      return block.items.flatMap((item) => searchesIn(item.children));
    return "children" in block ? searchesIn(block.children as BlockNode[]) : [];
  });

type State = "a-search-is-taken-out" | "the-text-stays";

law("a shared note: no search of a component block reaches a visitor", {
  statement:
    "Whatever the parser finds as the code of a component block, in the body as written, as the page reads it, or with its tasks as text, isn't in what a visitor is given. Nor is what is added for the parser.",
  authority: "src/modules/sharing/server/shared-body.ts; docs/architecture.md, Security and access",
  limits:
    "Bodies of up to 10 lines from a fixed set. A search written outside a component block is the note's own text, which a visitor reads.",
  inputs: fc.array(
    fc.record({
      before: fc.constantFrom(...BEFORE),
      text: fc.constantFrom(...TEXT),
      ends: fc.constantFrom("\n", "\n", "\n", "\n", "\r\n", "\r"),
    }),
    { minLength: 2, maxLength: 10 },
  ),
  runs: 2000,
  states: ["a-search-is-taken-out", "the-text-stays"],
  constructed: [
    {
      name: "a block beside a list marker, below a line of text",
      enters: ["a-search-is-taken-out", "the-text-stays"],
      input: [
        { before: "", text: "a[^1]", ends: "\n" },
        { before: "", text: "", ends: "\n" },
        { before: "- ", text: "```pad-stat", ends: "\n" },
        { before: "  ", text: "SEARCH", ends: "\n" },
        { before: "  ", text: "```", ends: "\n" },
      ],
    },
  ],
  check: (lines, reach: (state: State) => void) => {
    const body = lines
      .map(
        ({ before, text, ends }, i) =>
          before + text.replace("SEARCH", `query = "secret${i}"`) + ends,
      )
      .join("");
    const secrets = [body, taskTextAsText(body), asPageReads(body).text]
      .flatMap((text) => searchesIn(parseMarkdown(text).children))
      .flatMap((code) => code.match(/secret\d+"/g) ?? []);
    const { body: given } = withPlaceholders(body, () => "stat 0");
    for (const secret of secrets) expect(given).not.toContain(secret);
    expect(given).not.toContain("\uE001");
    if (secrets.length) reach("a-search-is-taken-out");
    if (secrets.length && given.includes("a[^1]")) reach("the-text-stays");
  },
});
