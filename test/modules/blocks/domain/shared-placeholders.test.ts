import { describe, expect, test } from "bun:test";

import {
  placeholderText,
  readPlaceholder,
  SHARED_FENCE,
  type SharedPlaceholder,
} from "@/modules/blocks/domain/shared-placeholders";

describe("shared-placeholders", () => {
  test("uses a fence language outside registered components", () => {
    expect(SHARED_FENCE).toBe("pad-shared");
  });

  test("round-trips every leaf component kind, row, and hidden placeholders", () => {
    const cases: SharedPlaceholder[] = [
      { kind: "view", ref: 0 },
      { kind: "stat", ref: 1 },
      { kind: "total", ref: 2 },
      { kind: "progress", ref: 3 },
      { kind: "history", ref: 4 },
      { kind: "chart", ref: 12 },
      { kind: "row", refs: [] },
      { kind: "row", refs: [0, 2, 5] },
      { kind: "hidden" },
    ];
    for (const item of cases) {
      expect(readPlaceholder(placeholderText(item))).toEqual(item);
    }
  });

  test("trims surrounding whitespace and normalizes internal spacing", () => {
    expect(readPlaceholder("  view   7 \n")).toEqual({ kind: "view", ref: 7 });
    expect(readPlaceholder("  row\t1   3  ")).toEqual({ kind: "row", refs: [1, 3] });
    expect(readPlaceholder("\nhidden  ")).toEqual({ kind: "hidden" });
    expect(placeholderText({ kind: "row", refs: [] })).toBe("row");
  });

  test("rejects unknown kinds, malformed refs, and wrong ref counts", () => {
    for (const bad of [
      "",
      "unknown 0",
      "form 0",
      "hidden 0",
      "view",
      "view 0 1",
      "view -1",
      "view 1.5",
      "view abc",
      "row -1",
      "row 1 nope",
      "chart 2.2",
    ]) {
      expect(readPlaceholder(bad)).toBeNull();
    }
  });
});
