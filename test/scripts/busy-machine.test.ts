import { expect, test } from "bun:test";

import { busyWarning } from "@scripts/busy-machine";

test("a measurement on a busy computer says that its times mean little, and a quiet one says nothing", () => {
  expect(busyWarning(12.2, 12)).toContain("load 12.2 on 12 threads");
  expect(busyWarning(0.3, 12)).toBeNull();
  // One thread's work is much on a small computer, and little on a large one.
  expect(busyWarning(1, 2)).not.toBeNull();
  expect(busyWarning(1, 12)).toBeNull();
});
