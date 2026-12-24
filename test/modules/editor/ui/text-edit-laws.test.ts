// Indenting and unindenting lines (src/modules/editor/ui/helpers/text-edit.ts) as laws, on bodies and selections of
// every shape.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { indent, type TextSel, unindent } from "@/modules/editor/ui/helpers/text-edit";

const body = fc
  .array(
    fc.constantFrom("", "a", "- b", "  - [ ] c", "\t1. d", "1. e", "10. f", " ", "  ", "é 🙂"),
    {
      maxLength: 6,
    },
  )
  .map((lines) => lines.join("\n"));

const selection: fc.Arbitrary<TextSel> = body.chain((value) =>
  fc
    .tuple(fc.nat({ max: value.length }), fc.nat({ max: value.length }))
    .map(([a, b]) => ({ value, start: Math.min(a, b), end: Math.max(a, b) })),
);

type State = "empty-first-line" | "ends-at-a-line-start";

law<TextSel, never, State>("indent then unindent", {
  statement: "indenting then unindenting gives back the same text and selection",
  authority: "src/modules/editor/ui/helpers/text-edit.ts: unindent takes away what indent added",
  limits:
    "Not the other order: unindenting loses how a line was indented (a tab, one space). Bodies with numbered items have a law of their own.",
  inputs: selection.filter((s) => !/^\s*\d+[.)]\s/m.test(s.value)),
  states: ["empty-first-line", "ends-at-a-line-start"],
  constructed: [
    {
      name: "cursor on an empty first line",
      enters: ["empty-first-line"],
      input: { value: "\na", start: 0, end: 0 },
    },
    {
      name: "selection ending where a line starts",
      enters: ["ends-at-a-line-start"],
      input: { value: "a\nb", start: 0, end: 2 },
    },
  ],
  check: (input, reach) => {
    if (input.value.startsWith("\n") && input.start === 0) reach("empty-first-line");
    if (input.end > input.start && input.value[input.end - 1] === "\n")
      reach("ends-at-a-line-start");
    expect(unindent(indent(input))).toEqual(input);
  },
});

/** A flat numbered list, and a selection in the text of the items after its first. */
const listSelection: fc.Arbitrary<TextSel> = fc
  .record({
    from: fc.integer({ min: 1, max: 12 }),
    texts: fc.array(fc.constantFrom("a", "bb", "é 🙂"), { minLength: 2, maxLength: 5 }),
    picks: fc.tuple(fc.nat(), fc.nat()),
  })
  .map(({ from, texts, picks }) => {
    const lines = texts.map((text, i) => `${from + i}. ${text}`);
    const value = lines.join("\n");
    // Every place in an item's text, not in its number: indenting rewrites that.
    const places: number[] = [];
    let at = 0;
    lines.forEach((line, i) => {
      if (i > 0) for (let c = line.indexOf(" ") + 1; c <= line.length; c++) places.push(at + c);
      at += line.length + 1;
    });
    const [a, b] = picks.map((n) => places[n % places.length]!) as [number, number];
    return { value, start: Math.min(a, b), end: Math.max(a, b) };
  });

law<TextSel, never, never>("indent then unindent, numbered", {
  statement: "indenting items of a numbered list then unindenting gives the list back",
  authority:
    "src/modules/editor/ui/helpers/text-edit.ts: both renumber to follow the list they land in",
  limits: "Flat lists numbered in order; a cursor in a number isn't kept.",
  inputs: listSelection,
  check: (input) => {
    expect(unindent(indent(input))).toEqual(input);
  },
});
