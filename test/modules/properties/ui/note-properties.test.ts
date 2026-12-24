import { describe, expect, test } from "bun:test";

import {
  editPlainTags,
  plainTagsText,
  propertyRows,
  setPropertyTag,
} from "@/modules/properties/ui/helpers/note-properties";

describe("a note's tag text, split into plain tags and properties", () => {
  test("the tag field shows the plain tags, typed spacing kept", () => {
    expect(plainTagsText("food, due:2026-12-20, urgent")).toBe("food, urgent");
    expect(plainTagsText("due:2026-12-20")).toBe("");
    expect(plainTagsText("food, ")).toBe("food, ");
    expect(plainTagsText("food, due:2026-12-20, urgent")).toBe("food, urgent");
    expect(plainTagsText("due:2026-12-20, urgent")).toBe("urgent");
  });

  test("the rows are the properties, the first of each name", () => {
    expect(propertyRows("amount:brl-1, urgent, amount:usd-2, category:food")).toEqual([
      { name: "amount", value: "brl-1" },
      { name: "category", value: "food" },
    ]);
  });

  test("editing the tag field keeps the properties, and what is typed as typed", () => {
    expect(editPlainTags("food, due:2026-12-20", "food, ")).toBe("food, , due:2026-12-20");
    expect(editPlainTags("food, due:2026-12-20", "food, rent")).toBe("food, rent, due:2026-12-20");
    expect(editPlainTags("due:2026-12-20", "")).toBe("due:2026-12-20");
    expect(editPlainTags("", "rent")).toBe("rent");
    expect(plainTagsText(editPlainTags("food, due:2026-12-20", "food, rent"))).toBe("food, rent");
  });

  test("setting a property replaces its tag in place, never adds a second one", () => {
    expect(setPropertyTag("food, due:2026-12-20, urgent", "due", "2026-12-21")).toBe(
      "food, due:2026-12-21, urgent",
    );
    expect(setPropertyTag("amount:brl-1, amount:usd-2", "amount", "brl-5")).toBe("amount:brl-5");
    expect(setPropertyTag("food", "due", "2026-12-21")).toBe("food, due:2026-12-21");
  });

  test("setting a property to nothing removes its tag", () => {
    expect(setPropertyTag("food, due:2026-12-20", "due", null)).toBe("food");
    expect(setPropertyTag("due:2026-12-20", "due", null)).toBe("");
    expect(setPropertyTag("food", "due", null)).toBe("food");
  });

  test("a property typed into the tag field replaces the note's one of its name", () => {
    expect(editPlainTags("food, due:2026-12-20", "food, due:2026-12-21")).toBe(
      "food, due:2026-12-21",
    );
  });

  test("a property added to a note with no tags has no leading separator", () => {
    expect(setPropertyTag("", "due", "2026-12-21")).toBe("due:2026-12-21");
  });
});
