// History's Changes (src/modules/editor/ui/helpers/changes.ts) as laws: runs of kept, removed and added lines
// that give back both bodies, never split a code fence, and mark what diffLines marks elsewhere.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { markChanges, type MarkedRun, wholeBlocks } from "@/modules/editor/ui/helpers/changes";
import { inFences } from "@/modules/notes/domain/checklist";
import { diffStats, lines } from "@/shared/diff/lines";

// Fence lines of both characters and lengths among plain and task lines, so blocks open, close,
// nest as text and stay unclosed; and lines that render only with the one above them: table rows,
// a line indented under an item, a setext underline.
const FENCES = ["```", "```pad-view", "~~~", "````"];
const JOINED = ["| a | b |", "| --- | --- |", "    - [ ] nested", "\tmore", "==="];
const line = fc.constantFrom(
  ...FENCES,
  ...JOINED,
  "a",
  "b",
  "",
  "- [ ] task",
  "- [x] task",
  "query: #x",
);
const plain = fc.constantFrom("a", "b", "", "- [ ] task", "- [x] task");
const body = (l: fc.Arbitrary<string>) => fc.array(l, { maxLength: 14 }).map((ls) => ls.join("\n"));

/** `a` edited in one spot (lines deleted, inserted or replaced), or rewritten. */
const edit = (a: string, l: fc.Arbitrary<string>): fc.Arbitrary<string> =>
  fc.oneof(
    fc.constant(a),
    fc
      .tuple(fc.nat(lines(a).length), fc.nat(3), fc.array(l, { maxLength: 4 }))
      .map(([at, n, ls]) =>
        [...lines(a).slice(0, at), ...ls, ...lines(a).slice(at + n)].join("\n"),
      ),
    body(l),
  );

const pairOf = (l: fc.Arbitrary<string>) =>
  body(l).chain((previous) => edit(previous, l).map((current) => ({ previous, current })));

const side = (runs: MarkedRun[], other: "removed" | "added") =>
  runs.filter((r) => r.mark !== other);

law("markChanges: the kept and removed lines are the previous body, kept and added this one", {
  statement:
    "Joining the kept and removed runs in order gives the previous body, the kept and added runs this body; no run is empty, and no two runs in a row have the same mark.",
  authority: "src/modules/editor/ui/helpers/changes.ts",
  limits: "Bodies of up to 14 lines from a small alphabet with fences.",
  inputs: pairOf(line),
  runs: 300,
  states: ["unchanged", "first", "changed"],
  constructed: [
    {
      name: "the same text",
      enters: ["unchanged"],
      input: { previous: "a\n\nb", current: "a\n\nb" },
    },
    { name: "the first revision", enters: ["first"], input: { previous: "", current: "a\n```" } },
    {
      name: "an item ticked",
      enters: ["changed"],
      input: { previous: "- [ ] task", current: "- [x] task" },
    },
  ],
  check: ({ previous, current }, reach) => {
    const runs = markChanges(previous, current);
    if (previous === current) reach("unchanged");
    else if (previous === "") reach("first");
    else reach("changed");
    expect(side(runs, "added").flatMap((r) => r.lines)).toEqual(lines(previous));
    expect(side(runs, "removed").flatMap((r) => r.lines)).toEqual(lines(current));
    for (const [i, run] of runs.entries()) {
      expect(run.lines.length).toBeGreaterThan(0);
      expect(run.mark).not.toBe(runs[i - 1]?.mark);
    }
  },
});

law("markChanges: a block that renders only whole is never split across runs", {
  statement:
    "On either side, every line of one fenced block (as the renderer reads the whole body) falls in one run, and so does every block wholeBlocks finds (a table, a line with what is indented under it, a setext heading), so each run rendered alone shows them as the whole body would.",
  authority: "src/modules/editor/ui/helpers/changes.ts: a fence is never split across marks",
  limits:
    "Bodies of up to 14 lines; fences by notes/domain/checklist.ts's reading of CommonMark's rules; which other lines go together is wholeBlocks' word, checked by example in changes.test.ts.",
  inputs: pairOf(line),
  runs: 300,
  states: ["block-kept", "block-changed"],
  constructed: [
    {
      name: "a line changed inside a block",
      enters: ["block-changed"],
      input: { previous: "```\na\n```", current: "```\nb\n```" },
    },
    {
      name: "a block kept beside a change",
      enters: ["block-kept"],
      input: { previous: "a\n```\nb\n```", current: "b\n```\nb\n```" },
    },
    {
      name: "a table row changed",
      enters: ["block-changed"],
      input: {
        previous: "| a | b |\n| --- | --- |\n| a | b |",
        current: "| a | b |\n| --- | --- |",
      },
    },
  ],
  check: ({ previous, current }, reach) => {
    const runs = markChanges(previous, current);
    for (const [other, text] of [
      ["added", previous],
      ["removed", current],
    ] as const) {
      const own = side(runs, other);
      // Each line of this side, with the run it is in.
      const owner = own.flatMap((run, n) => run.lines.map(() => n));
      const code = inFences(lines(text));
      code.forEach((isCode, i) => {
        if (isCode && code[i - 1]) expect(owner[i]).toBe(owner[i - 1]);
      });
      for (const [first, last] of wholeBlocks(lines(text))) {
        for (let i = first; i <= last; i++) expect(owner[i]).toBe(owner[first]);
        const mark = own[owner[first]!]?.mark;
        if (mark === "kept") reach("block-kept");
        else reach("block-changed");
      }
    }
  },
});

law("markChanges: without blocks that render only whole it marks what diffLines does", {
  statement:
    "When neither body has a code fence, a table, an indented line or a setext underline, the removed and added lines are as many as diffStats counts, so Changes agrees with Diff and with the +N −M in the list.",
  authority: "src/modules/editor/ui/helpers/changes.ts: the same logic as Diff",
  limits: "Bodies of plain and task lines only, up to 14 lines.",
  inputs: pairOf(plain),
  runs: 200,
  check: ({ previous, current }) => {
    const runs = markChanges(previous, current);
    const count = (mark: string) =>
      runs.filter((r) => r.mark === mark).reduce((n, r) => n + r.lines.length, 0);
    expect({ added: count("added"), removed: count("removed") }).toEqual(
      diffStats(previous, current),
    );
  },
});
