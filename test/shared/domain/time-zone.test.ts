import { expect, test } from "bun:test";

import { dayIn, isTimeZone } from "@/shared/domain/time-zone";

test("today is read in a time zone", () => {
  const now = Date.parse("2026-12-13T01:00:00Z");
  expect(dayIn("UTC", now)).toBe("2026-12-13");
  expect(dayIn("America/Sao_Paulo", now)).toBe("2026-12-12");
  expect(isTimeZone("Asia/Tokyo")).toBe(true);
  expect(isTimeZone("Mars/Olympus")).toBe(false);
});
