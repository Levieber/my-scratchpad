// History's Changes: what a revision changed, as runs of the note's lines (src/modules/editor/ui/helpers/changes.ts).
import { describe, expect, test } from "bun:test";

import { markChanges } from "@/modules/editor/ui/helpers/changes";

const text = (...rows: string[]) => rows.join("\n");

describe("markChanges", () => {
  test("a ticked item reads as the unticked line removed, then the ticked one added", () => {
    const before = text("# Launch", "- [ ] Draft the release notes", "- [ ] Book the call");
    const after = text("# Launch", "- [x] Draft the release notes", "- [ ] Book the call");
    expect(markChanges(before, after)).toEqual([
      { mark: "kept", lines: ["# Launch"] },
      { mark: "removed", lines: ["- [ ] Draft the release notes"] },
      { mark: "added", lines: ["- [x] Draft the release notes"] },
      { mark: "kept", lines: ["- [ ] Book the call"] },
    ]);
  });

  test("the first revision is all added, as Diff shows it", () => {
    expect(markChanges("", text("a", "", "b"))).toEqual([{ mark: "added", lines: ["a", "", "b"] }]);
  });

  test("an unchanged text is one kept run, and an empty one none", () => {
    expect(markChanges("a\nb", "a\nb")).toEqual([{ mark: "kept", lines: ["a", "b"] }]);
    expect(markChanges("", "")).toEqual([]);
  });

  test("a change inside a fenced block marks the whole block, old then new", () => {
    const view = (layout: string) =>
      text("Intro", "", "```pad-view", "query: #launch", layout, "```", "", "Outro");
    expect(markChanges(view("layout: list"), view("layout: board"))).toEqual([
      { mark: "kept", lines: ["Intro", ""] },
      {
        mark: "removed",
        lines: ["```pad-view", "query: #launch", "layout: list", "```"],
      },
      {
        mark: "added",
        lines: ["```pad-view", "query: #launch", "layout: board", "```"],
      },
      { mark: "kept", lines: ["", "Outro"] },
    ]);
  });

  test("a fence in front matter is kept whole too: cut in two, its end would open code below", () => {
    const note = (inside: string) => text("---", "```", inside, "```", "---", "- [ ] a");
    expect(markChanges(note("x"), note("y"))).toEqual([
      { mark: "kept", lines: ["---"] },
      { mark: "removed", lines: ["```", "x", "```"] },
      { mark: "added", lines: ["```", "y", "```"] },
      { mark: "kept", lines: ["---", "- [ ] a"] },
    ]);
  });

  test("a line added inside a code block marks the block, not only the line", () => {
    const before = text("```ts", "const a = 1;", "```");
    const after = text("```ts", "const a = 1;", "const b = 2;", "```");
    expect(markChanges(before, after)).toEqual([
      { mark: "removed", lines: ["```ts", "const a = 1;", "```"] },
      { mark: "added", lines: ["```ts", "const a = 1;", "const b = 2;", "```"] },
    ]);
  });

  test("opening a fence takes in the lines it now holds", () => {
    // "b" is the same line on both sides, but it is code only after.
    expect(markChanges(text("a", "b", "c"), text("a", "```", "b", "```", "c"))).toEqual([
      { mark: "kept", lines: ["a"] },
      { mark: "removed", lines: ["b"] },
      { mark: "added", lines: ["```", "b", "```"] },
      { mark: "kept", lines: ["c"] },
    ]);
  });

  test("a changed table row marks the whole table, which renders only whole", () => {
    const table = (cell: string) =>
      text("Prices:", "", "| plan | price |", "| --- | --- |", `| pro | ${cell} |`, "", "Done");
    expect(markChanges(table("$9"), table("$12"))).toEqual([
      { mark: "kept", lines: ["Prices:", ""] },
      { mark: "removed", lines: ["| plan | price |", "| --- | --- |", "| pro | $9 |"] },
      { mark: "added", lines: ["| plan | price |", "| --- | --- |", "| pro | $12 |"] },
      { mark: "kept", lines: ["", "Done"] },
    ]);
  });

  test("an item's lines indented under it go with it, so they never stand alone as code", () => {
    const list = (box: string) =>
      text(`- [${box}] Launch`, "    - [x] Book the room", "", "    More on it.", "- [ ] Later");
    expect(markChanges(list(" "), list("x"))).toEqual([
      {
        mark: "removed",
        lines: ["- [ ] Launch", "    - [x] Book the room", "", "    More on it."],
      },
      { mark: "added", lines: ["- [x] Launch", "    - [x] Book the room", "", "    More on it."] },
      { mark: "kept", lines: ["- [ ] Later"] },
    ]);
  });

  test("a setext heading's underline goes with its text", () => {
    expect(markChanges(text("Launch", "======", "a"), text("Launch day", "======", "a"))).toEqual([
      { mark: "removed", lines: ["Launch", "======"] },
      { mark: "added", lines: ["Launch day", "======"] },
      { mark: "kept", lines: ["a"] },
    ]);
  });
});
