import { describe, expect, test } from "bun:test";

import { suggest, tokenAt } from "@/modules/editor/ui/helpers/suggest";

const tags = [
  { tag: "status:todo", count: 5 },
  { tag: "launch", count: 4 },
  { tag: "status:doing", count: 2 },
  { tag: "log", count: 2 },
  { tag: "status:done", count: 0 },
];
const pages = [
  { id: "p1", title: "Home renovation" },
  { id: "p2", title: "Launch" },
];
const at = (q: string, caret = q.length) => suggest(q, caret, { tags, pages });
const labels = (q: string, caret?: number) => at(q, caret).map((s) => s.label);

describe("tokenAt", () => {
  test("finds the word the caret is in or just after", () => {
    expect(tokenAt("seo #sta", 8)).toEqual({ start: 4, end: 8, text: "#sta" });
    expect(tokenAt("#sta seo", 2)).toEqual({ start: 0, end: 4, text: "#sta" });
    expect(tokenAt("seo ", 4)).toEqual({ start: 4, end: 4, text: "" });
    expect(tokenAt('in:"Home reno', 13)).toEqual({ start: 0, end: 13, text: 'in:"Home reno' });
  });
});

describe("suggest", () => {
  test("a tag prefix as #prefix:*, with how many values it has, before matching tags", () => {
    const [first, ...rest] = at("#sta");
    expect(first).toMatchObject({ label: "#status:*", count: "3 values", next: "#status:* " });
    expect(rest.map((s) => s.label)).toEqual(["#status:todo", "#status:doing", "#status:done"]);
  });

  test("a prefix with its colon lists its values and counts", () => {
    expect(at("#status:").map((s) => [s.label, s.count])).toEqual([
      ["#status:*", "3 values"],
      ["#status:todo", "5"],
      ["#status:doing", "2"],
      ["#status:done", "0"],
    ]);
  });

  test("keeps the exclusion and the tags before a |", () => {
    expect(at("-#lo")[0]).toMatchObject({ label: "-#log", next: "-#log " });
    expect(at("#launch|#lo")[0]).toMatchObject({ label: "#launch|#log", next: "#launch|#log " });
  });

  test("replaces the word at the caret and puts the caret after the pick", () => {
    const pick = at("#sta seo", 4)[0]!;
    expect(pick.next).toBe("#status:* seo");
    expect(pick.caret).toBe(10);
  });

  test("in: suggests pages by title and inserts the id", () => {
    expect(at("in:hom")).toEqual([
      expect.objectContaining({ label: "Home renovation", next: "in:p1 ", detail: "page" }),
    ]);
    expect(at("-in:hom")).toEqual([]);
    // A title with a space, quoted, is still one word.
    expect(at('seo in:"home ren')).toEqual([
      expect.objectContaining({ label: "Home renovation", next: "seo in:p1 " }),
    ]);
  });

  test("author: values, excluded or not; the retired kind: isn't offered", () => {
    expect(labels("author:a")).toEqual(["author:agent"]);
    expect(labels("-author:h")).toEqual(["-author:human"]);
    expect(labels("client:p")).toEqual(["client:pwa", "client:pad"]);
    expect(labels("kind:")).toEqual([]);
    expect(labels("ki")).toEqual([]);
  });

  test("operators from the start of their name, half-picks keep suggesting", () => {
    expect(labels("-")).toEqual(["-#", "-author:", "-client:", "-caller:", "-model:"]);
    expect(at("au")[0]).toMatchObject({ label: "author:", next: "author:", more: true });
    expect(labels("in")).toEqual(["in:"]);
    expect(labels("invoice")).toEqual([]);
    expect(labels("")).toEqual([]);
  });

  test("what is typed already isn't suggested", () => {
    expect(labels("author:human")).toEqual([]);
    expect(labels("#log")).toEqual([]);
    expect(labels("#status:todo")).toEqual([]);
  });
});
