import { describe, expect, test } from "bun:test";

import { isEverydayList, isRecordPage, withRecordRole } from "@/modules/notes/domain/records";

describe("notes/records", () => {
  test("only the kind:records tag makes a page of records", () => {
    expect(isRecordPage({ tags: ["kind:records"] })).toBe(true);
    expect(isRecordPage({ tags: ["record", "kind:space"] })).toBe(false);
  });

  test("the role is switched on and off without touching other tags", () => {
    expect(withRecordRole(["a", "kind:space"], true)).toEqual(["a", "kind:space", "kind:records"]);
    expect(withRecordRole(["a", "kind:records"], true)).toEqual(["a", "kind:records"]);
    expect(withRecordRole(["a", "kind:records"], false)).toEqual(["a"]);
  });

  test("a list is everyday only while it searches for nothing", () => {
    expect(isEverydayList({})).toBe(true);
    expect(isEverydayList({ parent: "none", q: " " })).toBe(true);
    for (const search of [
      { q: "x" },
      { tags: ["a"] },
      { anyTags: [["a"]] },
      { notTags: ["a"] },
      { author: "agent" },
      { notAuthors: ["human"] },
      { under: "p" },
      { parent: "abc" },
      { shared: true },
    ])
      expect(isEverydayList(search)).toBe(false);
  });
});
