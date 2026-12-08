import { describe, expect, test } from "bun:test";

import { editTags, normTags } from "@/shared/tags";

describe("normTags", () => {
  test("trims, lowercases and drops blanks and repeats, keeping the order", () => {
    expect(normTags([" Todo", "idea", "TODO", "", "  "])).toEqual(["todo", "idea"]);
    expect(normTags("todo")).toEqual([]);
  });
});

describe("editTags", () => {
  test("adds after the tags it has and removes as stored, whatever the case", () => {
    expect(editTags(["a", "b"], { add: ["C", "a"], remove: [" B "] })).toEqual(["a", "c"]);
  });

  test("a tag both added and removed ends up removed; nothing given changes nothing", () => {
    expect(editTags(["a"], { add: ["x"], remove: ["X"] })).toEqual(["a"]);
    expect(editTags(["a", "b"], {})).toEqual(["a", "b"]);
  });
});
