import { describe, expect, test } from "bun:test";

import { isEverydayList, isRecordPage, withRecordRole } from "@/shared/records";

describe("shared/records", () => {
  test("only the kind:record tag makes a page of records", () => {
    expect(isRecordPage({ tags: ["kind:record"] })).toBe(true);
    expect(isRecordPage({ tags: ["record", "kind:space"] })).toBe(false);
  });

  test("the role is switched on and off without touching other tags", () => {
    expect(withRecordRole(["a", "kind:space"], true)).toEqual(["a", "kind:space", "kind:record"]);
    expect(withRecordRole(["a", "kind:record"], true)).toEqual(["a", "kind:record"]);
    expect(withRecordRole(["a", "kind:record"], false)).toEqual(["a"]);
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
