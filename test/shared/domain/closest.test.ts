import { expect, test } from "bun:test";

import { clip } from "@/shared/domain/closest";

test("a long text said back is cut without leaving half an emoji, which some programs refuse", () => {
  expect(clip("a".repeat(60))).toBe("a".repeat(60));
  expect(clip("a".repeat(61))).toBe(`${"a".repeat(59)}…`);
  const cut = clip("😀".repeat(40));
  expect(cut.isWellFormed()).toBe(true);
  expect(cut).toEndWith("…");
});
