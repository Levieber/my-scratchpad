import { describe, expect, test } from "bun:test";

import type { Note } from "@/app/ui/helpers/api";
import { RAIL_CHILDREN, railChildren } from "@/modules/notes/ui/helpers/rail-tree";

const note = (title: string, subpages = 0) => ({ id: title, title, subpages }) as Note;
const titles = (notes: Note[]) => notes.map((n) => n.title);
const plain = Array.from({ length: 12 }, (_, i) => note(`Note ${i + 10}`));

describe("a page's notes in the rail", () => {
  test("sub-pages come first, then plain notes, each in the order they came", () => {
    const notes = [note("Alpha"), note("Beta", 2), note("Gamma"), note("Delta", 1)];
    expect(titles(railChildren(notes))).toEqual(["Beta", "Delta", "Alpha", "Gamma"]);
  });

  test("ten at most, the sub-pages among them wherever they sort", () => {
    const shown = railChildren([...plain, note("Zulu", 3)]);
    expect(shown).toHaveLength(RAIL_CHILDREN);
    expect(titles(shown).slice(0, 2)).toEqual(["Zulu", "Note 10"]);
  });

  test("the note to keep takes the last place when it falls past the tenth, and only then", () => {
    const last = plain.at(-1)!;
    const shown = railChildren(plain, last);
    expect(shown).toHaveLength(RAIL_CHILDREN);
    expect(shown.at(-1)).toBe(last);
    expect(titles(shown.slice(0, -1))).toEqual(titles(plain.slice(0, RAIL_CHILDREN - 1)));
    expect(railChildren(plain, plain[3])).toEqual(plain.slice(0, RAIL_CHILDREN));
  });
});
