// What holds of any note read in parts, however its headings repeat or its lines are cut.
import { expect } from "bun:test";

import { parseMarkdown } from "@tanstack/markdown/parser";
import { law } from "@test/laws";
import * as fc from "fast-check";

import { outlineOf, partOf } from "@/modules/notes/domain/parts";

const line = fc.oneof(
  fc
    .tuple(
      fc.integer({ min: 1, max: 3 }),
      fc.constantFrom("Tasks", "tasks", "Tasks (1)", "A > Tasks", "A", "# x", "C#", "Ação 😀"),
      fc.constantFrom("", " ##", "\r"),
    )
    .map(([level, name, end]) => `${"#".repeat(level)} ${name}${end}`),
  fc.constantFrom("", "text", "😀😀😀", "- [ ] task", "```", "````", "~~~", "    # code", "#tag"),
  fc.constantFrom("1. step", "- item", "   # in a step", "    ```", "> # quoted", "---", "[x]: /y"),
);
const note = fc.array(line, { maxLength: 25 }).map((lines) => lines.join("\n"));

const partIn = (body: string, asked: Parameters<typeof partOf>[1]) => {
  const found = partOf(body, asked);
  if ("refused" in found)
    throw new Error(`refused ${JSON.stringify(asked)}: ${found.refused.rule}`);
  return found;
};

law("A note's outline", {
  statement:
    "names each section as no other, gives its lines and size, and each name and range reads that same text",
  authority: "the description of GET /api/notes/{id}/outline",
  limits:
    "headings of three levels in notes of 25 lines; the limit of sections is in parts.test.ts",
  inputs: note,
  runs: 300,
  states: ["repeated", "in code", "none"],
  constructed: [
    { name: "one name that is another's number", enters: ["repeated"], input: "# A\n# A\n# A (1)" },
    { name: "a heading in code", enters: ["in code"], input: "# A\n```\n# B\n```" },
    { name: "no heading", enters: ["none"], input: "text" },
  ],
  check: (body, reach) => {
    const { sections } = outlineOf(body);
    if (!sections.length) reach("none");
    if (sections.some(({ name }) => /\(\d\)$| > /.test(name))) reach("repeated");
    if (/^(```|~~~)[^]*^#+ /m.test(body)) reach("in code");
    expect(new Set(sections.map(({ name }) => name.toLowerCase())).size).toBe(sections.length);
    for (const { name, from_line, to_line, chars } of sections) {
      const byName = partIn(body, { section: name });
      expect(byName).toMatchObject({ section: name, from_line, to_line });
      expect(byName.part).toBe(
        body
          .split("\n")
          .slice(from_line - 1, to_line)
          .join("\n"),
      );
      expect(byName.part).toHaveLength(chars);
      expect(partIn(body, { lines: `${from_line}-${to_line}` }).part).toBe(byName.part);
    }
  },
});

law("The sections of a note", {
  statement: "are the headings its Read view shows, in order and with their levels",
  authority: "@tanstack/markdown, which draws the Read view",
  limits: "headings in a list or a quote, and one with no text, which aren't sections",
  inputs: note,
  runs: 300,
  check: (body) => {
    const shown = parseMarkdown(body).children.flatMap((node) =>
      node.type === "heading" ? [node.depth] : [],
    );
    expect(outlineOf(body).sections.map(({ level }) => level)).toEqual(shown);
  },
});

law("A part read a few characters at a time", {
  statement: "is what was asked for, byte for byte, and each read goes on and says its own lines",
  authority: "the description of GET /api/notes/{id}/part",
  limits: "a note that doesn't change between two reads",
  inputs: fc.record({ body: note, max_chars: fc.integer({ min: 1, max: 40 }) }),
  runs: 300,
  states: ["cut", "inside a line"],
  constructed: [
    { name: "after a line", enters: ["cut"], input: { body: "one\ntwo", max_chars: 5 } },
    { name: "a long line", enters: ["inside a line"], input: { body: "😀😀😀", max_chars: 3 } },
  ],
  check: ({ body, max_chars }, reach) => {
    let read = "";
    let from_char: number | undefined = 1;
    while (from_char !== undefined) {
      const found = partIn(body, { from_char, max_chars });
      expect(found.part.isWellFormed()).toBe(true);
      expect(found.from_line).toBe(read.split("\n").length);
      read += found.part;
      const { left_out } = found;
      if (left_out) {
        reach("cut");
        if (!found.part.endsWith("\n")) reach("inside a line");
        expect(left_out.from_char).toBeGreaterThan(from_char);
        expect(left_out.chars).toBe(body.length - read.length);
      }
      from_char = left_out?.from_char;
    }
    expect(read).toBe(body);
  },
});
