import { describe, expect, test } from "bun:test";

import { insertBlock } from "@/modules/editor/ui/helpers/block-edit";

describe("insertBlock", () => {
  test("sits on lines of its own, with a blank line either side", () => {
    expect(insertBlock({ value: "ab", start: 1, end: 1 }, "X")).toEqual({
      value: "a\n\nX\n\nb",
      start: 4,
      end: 4,
    });
  });

  test("adds only the blank lines that are missing", () => {
    expect(insertBlock({ value: "a\n\nb", start: 3, end: 3 }, "X").value).toBe("a\n\nX\n\nb");
    expect(insertBlock({ value: "", start: 0, end: 0 }, "X").value).toBe("X");
    expect(insertBlock({ value: "a\n", start: 2, end: 2 }, "X").value).toBe("a\n\nX");
  });

  test("replaces the selection", () => {
    expect(insertBlock({ value: "keep gone keep", start: 5, end: 9 }, "X").value).toBe(
      "keep \n\nX\n\n keep",
    );
  });
});
