import { expect, test } from "bun:test";

import { busyWarning } from "@scripts/busy-machine";

test("a measurement on a busy computer says that its times mean little, and a quiet one says nothing", () => {
  expect(busyWarning(0.17)).toContain("17% of its processor is in use");
  expect(busyWarning(0.05)).toBeNull();
});
