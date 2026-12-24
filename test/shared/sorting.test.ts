import { describe, expect, test } from "bun:test";

import {
  orderNotes,
  optionOf,
  readNoteSort,
  sortOfOption,
  sortText,
  tableValue,
} from "@/modules/views/domain/sorting";

const note = (over: Partial<Parameters<typeof tableValue>[0]> = {}) => ({
  title: "T",
  tags: [] as string[],
  author: "human",
  updated_at: "2026-01-01T00:00:00.000Z",
  progress: { done: 0, total: 0 },
  ...over,
});

describe("tableValue", () => {
  test("sorts progress by the share done, with no tasks below none done", () => {
    const value = (done: number, total: number) =>
      tableValue(note({ progress: { done, total } }), "progress");
    expect([value(0, 0), value(0, 2), value(1, 2), value(3, 3)]).toEqual([-1, 0, 0.5, 1]);
  });

  test("titles ignore case; tags read as one string; updated is its time", () => {
    const n = note({ title: "Zebra", tags: ["b", "a"], updated_at: "2026-01-02T00:00:00.000Z" });
    expect(tableValue(n, "title")).toBe("zebra");
    expect(tableValue(n, "tags")).toBe("b a");
    expect(tableValue(n, "updated")).toBe("2026-01-02T00:00:00.000Z");
  });
});

describe("orderNotes", () => {
  const notes = [
    note({ title: "b", tags: ["due:2026-02-01"], updated_at: "2026-01-02T00:00:00.000Z" }),
    note({ title: "A", tags: ["due:2026-01-01", "amount:-30"] }),
    note({ title: "c", tags: ["amount:10"], updated_at: "2026-01-03T00:00:00.000Z" }),
  ];
  const titles = (text: string) => orderNotes(notes, readNoteSort(text)!).map((n) => n.title);

  test("by a column, ties keeping the order given", () => {
    expect(titles("title")).toEqual(["A", "b", "c"]);
    expect(titles("-title")).toEqual(["c", "b", "A"]);
    expect(titles("-updated")).toEqual(["c", "b", "A"]);
    expect(titles("author")).toEqual(["b", "A", "c"]);
  });

  test("by a property or its magnitude, notes without it last", () => {
    expect(titles("due")).toEqual(["A", "b", "c"]);
    expect(titles("-due")).toEqual(["b", "A", "c"]);
    expect(titles("abs(amount)")).toEqual(["c", "A", "b"]);
    expect(titles("-abs(amount)")).toEqual(["A", "c", "b"]);
  });

  test("a column's name is the column, even when a note carries a property by that name", () => {
    const tagged = [
      note({ title: "x", tags: ["updated:1"], updated_at: "2026-02-01T00:00:00Z" }),
      note({ title: "y", tags: ["updated:2"] }),
    ];
    expect(orderNotes(tagged, readNoteSort("updated")!).map((n) => n.title)).toEqual(["y", "x"]);
  });
});

describe("a stored sort", () => {
  test("is read from options.sort, and written back the same", () => {
    expect(sortOfOption({ by: "due", desc: true })).toEqual({ by: "due", desc: true });
    expect(sortOfOption({ by: "abs(amount)" })).toEqual({ by: "amount", desc: false, abs: true });
    for (const stored of [undefined, null, "title", { by: 1 }, { by: "a:b" }, { by: "" }])
      expect(sortOfOption(stored)).toBeNull();
    for (const text of ["title", "-due", "abs(amount)", "-abs(amount)"]) {
      const sort = readNoteSort(text)!;
      expect(sortOfOption(optionOf(sort))).toEqual(sort);
      expect(sortText(sort)).toBe(text);
    }
  });
});
