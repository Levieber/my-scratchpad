import { expect } from "bun:test";

// What is done to a body so that the parser reads code beside a list marker
// (src/modules/notes/domain/task-text.ts), as laws: it is there for definitions, and changes nothing else.
import type { BlockNode } from "@tanstack/markdown";
import { parseMarkdown } from "@tanstack/markdown/parser";
import { law } from "@test/laws";
import * as fc from "fast-check";

import { tabsAsSpaces } from "@/modules/notes/domain/checklist";
import { asPageReads, taskTextAsText } from "@/modules/notes/domain/task-text";

const LINES = [
  "- a",
  "- [ ] task",
  "1. step",
  "  - sub",
  "- - sub",
  "- ```",
  "1. ```yaml",
  "- ````md",
  "+ ~~~",
  "-\t```",
  "```",
  "~~~",
  "  ```",
  "  ~~~",
  "   ```",
  "  ````",
  "    ```",
  "\t```",
  "> ```",
  "  text",
  "    code",
  "\tcode",
  "out",
  "> quote",
  "# title",
  "---",
  "",
  "",
];

/** What a body can start with that the page skips, with a fence that would open code in the rest. */
const FRONT = [[], [], [], ["---", "```", "---"], ["---", "- ~~~", "\t- a", "---"]];

/** A body of these lines, as a file from any system has them. */
const bodyOf = (lines: readonly string[]) =>
  fc
    .record({
      front: fc.constantFrom(...FRONT),
      lines: fc.array(fc.constantFrom(...lines), { maxLength: 9 }),
      ends: fc.constantFrom("\n", "\n", "\r\n"),
      mark: fc.constantFrom("", "", "\uFEFF"),
    })
    .map(({ front, lines: of, ends, mark }) => mark + [...front, ...of].join(ends));

const readAs = (blocks: BlockNode[]) =>
  // How many blank lines end a code block that nothing closes isn't seen.
  JSON.stringify(blocks).replace(/(?:\\n)+"/g, '"');

law("the page's reading: without definitions, a note is read as the parser reads it", {
  statement:
    "What asPageReads() does for the definitions of links and footnotes changes nothing in a body that has none: the parser reads the same blocks with it and without it.",
  authority: "src/modules/notes/domain/task-text.ts",
  limits:
    "Bodies of up to 9 lines from a fixed set, without tables: one right below a list item ends it for the parser alone, so a badly closed fence below it can be read another way.",
  inputs: bodyOf(LINES),
  runs: 3000,
  model: (body) =>
    readAs(parseMarkdown(taskTextAsText(tabsAsSpaces(body.replace(/^\uFEFF/, "")))).children),
  run: (body) => {
    const { text, shown } = asPageReads(body);
    return readAs(shown(parseMarkdown(text).children));
  },
});

type State = "definition-kept" | "link-below";

law("the page's reading: closed code beside a marker keeps its lines, and what is below it works", {
  statement:
    "A block that opens beside a list marker and is closed shows each of its lines as written, whatever they look like, and a link or a footnote defined below it works.",
  authority: "src/modules/notes/domain/task-text.ts",
  limits:
    "One block, indented with spaces or a tab, below lines that leave no code open. Beside a task's box, a fence is the task's text.",
  inputs: fc.record({
    marker: fc.constantFrom("- ", "* ", "1. ", "10. ", "- - ", "-\t"),
    fence: fc.constantFrom("````", "~~~~"),
    code: fc.array(
      fc.constantFrom(
        "[a]: b",
        "[^1]: x",
        "[r]: /no",
        "```",
        "~~~",
        "```js",
        "  in",
        "x",
        "",
        "| a |",
      ),
      { maxLength: 6 },
    ),
    above: fc.constantFrom("", "text\n\n", "- a\n", "```\nx\n```\n\n", "---\n```\n---\n"),
    ends: fc.constantFrom("\n", "\r\n"),
  }),
  runs: 2000,
  states: ["definition-kept", "link-below"],
  constructed: [
    {
      name: "a section of a settings file in a step",
      enters: ["definition-kept", "link-below"],
      input: { marker: "1. ", fence: "````", code: ["[a]: b"], above: "", ends: "\n" },
    },
  ],
  check: ({ marker, fence, code, above, ends }, reach: (state: State) => void) => {
    const indent = marker === "-\t" ? "\t" : " ".repeat(marker.length);
    const block = [marker + fence, ...code.map((l) => l && indent + l), indent + fence];
    const below = ["", "see [r][] and[^1]", "", "[r]: /yes", "[^1]: foot"];
    const { text, shown } = asPageReads(
      (above + [...block, ...below].join("\n")).replaceAll("\n", ends),
    );
    const children = shown(parseMarkdown(text).children);
    const all = JSON.stringify(children);
    expect(all).toContain(`"value":${JSON.stringify(code.join("\n"))}`);
    if (code.includes("[a]: b")) reach("definition-kept");
    expect(all).toContain('"href":"/yes"');
    expect(children.at(-1)?.type).toBe("footnotes");
    reach("link-below");
  },
});

law("the page's reading: what is added for the parser is never shown", {
  statement: "No character that asPageReads() adds is in what shown() answers.",
  authority: "src/modules/notes/domain/task-text.ts",
  limits: "Bodies of up to 9 lines from a fixed set that have none of those characters.",
  inputs: bodyOf([...LINES, "[a]: b", "  [a]: b", "  [^1]: x", "[^1]: x", "see [a][] and[^1]"]),
  runs: 3000,
  check: (body) => {
    const { text, shown } = asPageReads(body);
    expect(JSON.stringify(shown(parseMarkdown(text)))).not.toContain("\uE001");
  },
});

law("the page's reading: code that its item ends leaves the links below it working", {
  statement:
    "A block in a list item that nothing closes ends with the item: a link or a footnote defined below the item works, whatever the block's lines are.",
  authority: "src/modules/notes/domain/task-text.ts",
  limits:
    "One block, on a line of its own or beside the marker, with no line of code further out than its item.",
  inputs: fc.record({
    opens: fc.constantFrom("1. a\n   ", "1. ", "10. a\n    ", "- a\n  ", "- "),
    fence: fc.constantFrom("```", "~~~", "````js"),
    code: fc.array(fc.constantFrom("x", "  in", "[a]: b", "[r]: /no", ""), { maxLength: 4 }),
    after: fc.constantFrom("out", "# title", "---"),
    ends: fc.constantFrom("\n", "\r\n"),
  }),
  runs: 1000,
  check: ({ opens, fence, code, after, ends }) => {
    const indent = " ".repeat(/[^\n]*$/.exec(opens)![0].length);
    const block = [opens + fence, ...code.map((l) => l && indent + l)];
    const below = ["", after, "", "see [r][] and[^1]", "", "[r]: /yes", "[^1]: foot"];
    const { text, shown } = asPageReads([...block, ...below].join("\n").replaceAll("\n", ends));
    const children = shown(parseMarkdown(text).children);
    expect(JSON.stringify(children)).toContain('"href":"/yes"');
    expect(children.at(-1)?.type).toBe("footnotes");
  },
});
