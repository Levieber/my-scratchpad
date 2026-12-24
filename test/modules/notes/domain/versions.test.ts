import { describe, expect, test } from "bun:test";

import { ifMatchHeader } from "@/modules/notes/domain/versions";

describe("ifMatchHeader", () => {
  test("quotes a bare updated_at and leaves an entity tag as it is", () => {
    expect(ifMatchHeader("2026-12-06T15:35:35.464Z")).toBe('"2026-12-06T15:35:35.464Z"');
    for (const tag of ['"2026-12-06T15:35:35.464Z"', 'W/"x"', "*"])
      expect(ifMatchHeader(tag)).toBe(tag);
  });
});
