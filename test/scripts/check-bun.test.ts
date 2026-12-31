import { describe, expect, test } from "bun:test";

import { packageManager, scripts } from "@package";
import { bunVersionError, requiredBun } from "@scripts/check-bun";

describe("check-bun", () => {
  test("reads the pinned Bun version from packageManager", () => {
    expect(requiredBun("bun@1.5.0")).toBe("1.5.0");
    expect(requiredBun("npm@10.0.0")).toBeNull();
    expect(requiredBun(undefined)).toBeNull();
    expect(requiredBun(packageManager)).not.toBeNull();
  });

  test("rejects an older Bun and accepts the pinned version or newer", () => {
    expect(bunVersionError("1.4.5", "1.5.0")).toContain("Bun 1.5.0 or newer");
    expect(bunVersionError("1.4.5", "1.5.0")).toContain("this is Bun 1.4.5");
    expect(bunVersionError("1.5.0", "1.5.0")).toBeNull();
    expect(bunVersionError("1.6.0", "1.5.0")).toBeNull();
  });

  test("every lint script checks the Bun version before calling built-in bun lint or bun fmt", () => {
    for (const hook of ["prelint", "prelint:fix", "prelint:iac"] as const)
      expect(scripts[hook]).toStartWith("bun scripts/check-bun.ts");
  });
});
