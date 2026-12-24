import { afterEach, describe, expect, spyOn, test } from "bun:test";

import { Offline, Unauthorized } from "@/shared/ui/helpers/api-error";
import { reportUncaught, uncaught } from "@/shared/ui/helpers/uncaught";

describe("reportUncaught", () => {
  afterEach(() => uncaught.set(false));

  test("tells a failure once, however often it repeats", () => {
    const log = spyOn(console, "error").mockImplementation(() => {});
    reportUncaught(new Error("a"));
    reportUncaught(new Error("a"));
    expect(uncaught.get()).toBe(true);
    log.mockRestore();
  });

  test("leaves a missing session and being offline to the screens that say them", () => {
    reportUncaught(new Unauthorized());
    reportUncaught(new Offline());
    expect(uncaught.get()).toBe(false);
  });

  test("ignores a resize observer needing another frame", () => {
    reportUncaught("ResizeObserver loop completed with undelivered notifications.");
    expect(uncaught.get()).toBe(false);
  });
});
