import { describe, expect, test } from "bun:test";

import * as Schema from "effect/Schema";

import {
  DEFAULT_GROUP_BY,
  DEFAULT_LAYOUT,
  inDoneGroup,
  LAYOUT_KEYS,
  LAYOUTS,
  LAYOUTS_VERSION,
  mergePatch,
  mergeViewOptions,
  readHighlightRules,
  readPropertyNames,
  readTableColumns,
  shownLayout,
} from "@/modules/views/domain/layouts";
import { KnownViewOptions, LAYOUT_OPTIONS } from "@/shared/domain/domain";

describe("layouts", () => {
  test("keys are unique, the default is one of them, and each has its options", () => {
    expect(new Set(LAYOUT_KEYS).size).toBe(LAYOUT_KEYS.length);
    expect(LAYOUT_KEYS).toContain(DEFAULT_LAYOUT);
    for (const { since } of LAYOUTS) expect(since).toBeLessThanOrEqual(LAYOUTS_VERSION);
    expect(Object.keys(LAYOUT_OPTIONS).toSorted()).toEqual([...LAYOUT_KEYS].toSorted());
  });

  test("every layout's options are checked on a view", () => {
    for (const fields of Object.values(LAYOUT_OPTIONS))
      for (const [name, schema] of Object.entries(fields))
        expect([
          name,
          KnownViewOptions.fields[name as keyof typeof KnownViewOptions.fields],
        ]).toEqual([name, schema]);
  });

  test("a view without a layout shows the device's preference", () => {
    expect(shownLayout(null, "grid")).toEqual({ layout: "grid" });
    expect(shownLayout(undefined)).toEqual({ layout: DEFAULT_LAYOUT });
    expect(shownLayout("table", "grid")).toEqual({ layout: "table" });
  });

  test("a layout from a newer app shows as the list, and says which it was", () => {
    expect(shownLayout("calendar", "grid")).toEqual({ layout: "list", unknown: "calendar" });
  });
});

describe("mergePatch (RFC 7396)", () => {
  test("merges objects key by key, removes keys set to null, replaces anything else", () => {
    const target = { sort: { by: "title", desc: true, nulls: "last" }, future: [1, 2], keep: 1 };
    expect(mergePatch(target, { sort: { desc: null }, future: [3], gone: null })).toEqual({
      sort: { by: "title", nulls: "last" },
      future: [3],
      keep: 1,
    });
  });

  test("leaves its target as it was", () => {
    const target = { a: { b: 1 } };
    mergePatch(target, { a: { b: 2 } });
    expect(target).toEqual({ a: { b: 1 } });
  });

  test("a patch that isn't an object replaces the whole", () => {
    expect(mergePatch({ a: 1 }, [1])).toEqual([1]);
    expect(mergePatch("x", { a: 1 })).toEqual({ a: 1 });
  });
});

describe("KnownViewOptions", () => {
  test("checks the options it knows and lets the others through", () => {
    const check = Schema.is(KnownViewOptions);
    expect(check({ sort: { by: "updated", desc: true }, swimlanes: "status:" })).toBe(true);
    expect(check({ sort: { by: "due" } })).toBe(true);
    expect(check({ sort: { by: "abs(amount)", desc: true } })).toBe(true);
    for (const by of ["", "a:b", "-due", "abs()", "abs(a:b)"])
      expect(check({ sort: { by } })).toBe(false);
  });
});

describe("mergeViewOptions", () => {
  const current = {
    groupBy: { by: "prefix", prefix: "status:", columns: ["todo"], hideNone: true },
    sort: { by: "title", desc: true },
    swimlanes: "status:",
  };

  test("a groupBy naming its by keeps only the keys it sends: the old grouping's go", () => {
    expect(mergeViewOptions(current, { groupBy: { by: "tags", tags: ["a"] } })).toEqual({
      groupBy: { by: "tags", tags: ["a"] },
      sort: { by: "title", desc: true },
      swimlanes: "status:",
    });
    // Nulls in it remove nothing that is left, and aren't stored.
    expect(
      mergeViewOptions(current, { groupBy: { by: "checklist", hideNone: null } }),
    ).toMatchObject({ groupBy: { by: "checklist" } });
  });

  test("a groupBy without by, and every other option (sort too), merge per RFC 7396", () => {
    expect(
      mergeViewOptions(current, { groupBy: { hideNone: null }, sort: { desc: null } }),
    ).toEqual({
      groupBy: { by: "prefix", prefix: "status:", columns: ["todo"] },
      sort: { by: "title" },
      swimlanes: "status:",
    });
    expect(mergeViewOptions(current, { groupBy: null, swimlanes: null })).toEqual({
      sort: { by: "title", desc: true },
    });
  });

  test("a groupBy without by over a view that groups by nothing merges over the default", () => {
    expect(mergeViewOptions({}, { groupBy: { hideNone: true } })).toEqual({
      groupBy: { ...DEFAULT_GROUP_BY, hideNone: true },
    });
  });

  test("leaves its arguments as they were", () => {
    const before = structuredClone(current);
    mergeViewOptions(current, { groupBy: { by: "tags", tags: ["a"] } });
    expect(current).toEqual(before);
  });
});

describe("view properties and highlight options", () => {
  test("are options of the layouts that show notes, checked on a view", () => {
    for (const layout of ["list", "grid", "table", "board", "sections"] as const) {
      expect(Object.keys(LAYOUT_OPTIONS[layout])).toContain("properties");
      expect(Object.keys(LAYOUT_OPTIONS[layout])).toContain("highlight");
    }
    const decode = Schema.decodeUnknownSync(KnownViewOptions);
    const rule = { when: "due<today", tone: "danger", label: "overdue" } as const;
    expect(decode({ properties: ["date", "amount"], highlight: [rule] })).toEqual({
      properties: ["date", "amount"],
      highlight: [rule],
    });
    expect(() => decode({ properties: "due" })).toThrow();
    expect(() => decode({ highlight: "due" })).toThrow();
    expect(() => decode({ highlight: [{ ...rule, tone: "loud" }] })).toThrow();
    expect(() => decode({ highlight: [{ when: "due<today", tone: "danger" }] })).toThrow();
    expect(
      decode({ highlight: [{ ...rule, tone: "success", style: "text", icon: "check" }] }),
    ).toBeDefined();
    expect(() => decode({ highlight: [{ ...rule, icon: "rocket" }] })).toThrow();
  });

  test("a properties list replaces the view's, as any array does", () => {
    expect(mergeViewOptions({ properties: ["a", "b"] }, { properties: ["c"] })).toEqual({
      properties: ["c"],
    });
    expect(mergeViewOptions({ highlight: [{ when: "a" }] }, { highlight: null })).toEqual({});
  });
});

describe("inDoneGroup", () => {
  const note = (tags: string[], done = 0, total = 0) => ({ tags, progress: { done, total } });

  test("a status board's done column, which a view without grouping has too", () => {
    expect(inDoneGroup(note(["status:done"]))).toBe(true);
    expect(inDoneGroup(note(["status:doing"]))).toBe(false);
    expect(inDoneGroup(note(["stage:done"]), { by: "prefix", prefix: "stage:" })).toBe(true);
    expect(inDoneGroup(note(["status:done"]), { by: "prefix", prefix: "stage:" })).toBe(false);
  });

  test("a tag column named done, or a finished checklist", () => {
    expect(inDoneGroup(note(["done"]), { by: "tags", tags: ["todo", "done"] })).toBe(true);
    expect(inDoneGroup(note(["todo"]), { by: "tags", tags: ["todo", "done"] })).toBe(false);
    expect(inDoneGroup(note([], 2, 2), { by: "checklist" })).toBe(true);
    expect(inDoneGroup(note([], 1, 2), { by: "checklist" })).toBe(false);
    expect(inDoneGroup(note([], 0, 0), { by: "checklist" })).toBe(false);
  });
});

describe("reading stored view options", () => {
  const rule = { when: "due<today", tone: "danger", label: "overdue" } as const;

  test("property names are trimmed, lowercase and unique; anything else is left out", () => {
    expect(readPropertyNames([" Due", "due", "Amount", 3, ""])).toEqual(["due", "amount"]);
    expect(readPropertyNames("due")).toEqual([]);
  });

  test("highlight rules lacking a comparison, tone or label are left out", () => {
    expect(readHighlightRules([rule, { ...rule, tone: "loud" }, { when: "x" }, 3])).toEqual([rule]);
    expect(readHighlightRules("due")).toEqual([]);
  });

  test("a style or icon this version doesn't know is dropped, one it knows is kept", () => {
    expect(readHighlightRules([{ ...rule, style: "text", icon: "flag" }])).toEqual([
      { ...rule, style: "text", icon: "flag" },
    ]);
    expect(readHighlightRules([{ ...rule, style: "neon", icon: "rocket" }])).toEqual([rule]);
  });
});

describe("tableColumns", () => {
  test("keeps the title first and the usual order, leaving out what no table has", () => {
    expect(readTableColumns(["updated", "tags", "kind"])).toEqual(["title", "tags", "updated"]);
    expect(readTableColumns([])).toEqual(["title"]);
  });

  test("a view that chose none shows them all", () => {
    expect(readTableColumns(undefined)).toBeNull();
    expect(readTableColumns("updated")).toBeNull();
  });

  test("is a table option, checked on a view", () => {
    expect(Object.keys(LAYOUT_OPTIONS.table)).toContain("tableColumns");
    const decode = Schema.decodeUnknownSync(KnownViewOptions);
    expect(decode({ tableColumns: ["title", "updated"] })).toEqual({
      tableColumns: ["title", "updated"],
    });
    expect(() => decode({ tableColumns: ["kind"] })).toThrow();
  });
});
