import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

import { ACROSS_BROWSERS, e2eBrowser } from "@scripts/e2e-browser";
import { planTestRun } from "@scripts/run-tests";
import { ROOT, spawnEnv } from "@test/support";

describe("planTestRun", () => {
  test("e2e runs test/e2e in parallel with timings and shared browser fixtures when there is a browser", () => {
    const plan = planTestRun({
      mode: "e2e",
      extraArgs: [],
      cpus: 12,
      browser: "chrome",
      timingsPath: "test/timings.json",
    });
    expect(plan).toEqual({
      needsBrowser: true,
      needsPrebuilt: true,
      args: ["test", "test/e2e", "--parallel=6", "--timings=test/timings.json"],
    });
  });

  test("all runs the full suite in parallel with timings and shared browser fixtures when there is a browser", () => {
    const plan = planTestRun({
      mode: "all",
      extraArgs: [],
      cpus: 12,
      browser: "chrome",
      timingsPath: "test/timings.json",
    });
    expect(plan).toEqual({
      needsBrowser: true,
      needsPrebuilt: true,
      args: ["test", "--parallel=6", "--timings=test/timings.json"],
    });
  });

  test("another browser runs the files where browsers differ, each of which exists", async () => {
    const { args } = planTestRun({
      mode: "e2e",
      extraArgs: [],
      cpus: 4,
      browser: "webkit",
      timingsPath: null,
    });
    expect(args).toEqual(["test", ...ACROSS_BROWSERS, "--parallel=4"]);
    // `bun test` runs the others without a word when one is gone.
    for (const file of ACROSS_BROWSERS)
      expect([file, await Bun.file(join(ROOT, file)).exists()]).toEqual([file, true]);
  });

  test("skips shared browser fixtures when there is no browser", () => {
    const plan = planTestRun({
      mode: "all",
      extraArgs: [],
      cpus: 8,
      browser: null,
      timingsPath: "test/timings.json",
    });
    expect(plan).toEqual({
      needsBrowser: false,
      needsPrebuilt: false,
      args: ["test", "--parallel=6", "--timings=test/timings.json"],
    });
  });

  test("preserves caller flags, shards, and explicit --parallel or --timings overrides", () => {
    const sharded = planTestRun({
      mode: "e2e",
      extraArgs: ["--shard=2/4", "-t", "contrast"],
      cpus: 2,
      browser: "chrome",
      timingsPath: "test/timings.json",
    });
    expect(sharded.args).toEqual([
      "test",
      "test/e2e",
      "--parallel=2",
      "--timings=test/timings.json",
      "--shard=2/4",
      "-t",
      "contrast",
    ]);

    const custom = planTestRun({
      mode: "e2e",
      extraArgs: ["--parallel=3", "--timings=/tmp/custom.json"],
      cpus: 12,
      browser: "chrome",
      timingsPath: "test/timings.json",
    });
    expect(custom.args).toEqual(["test", "test/e2e", "--parallel=3", "--timings=/tmp/custom.json"]);
  });

  test("omits --timings when no timings file is provided", () => {
    const plan = planTestRun({
      mode: "e2e",
      extraArgs: [],
      cpus: 4,
      browser: "chrome",
      timingsPath: null,
    });
    expect(plan.args).toEqual(["test", "test/e2e", "--parallel=4"]);
  });

  test("changed adds --changed unless the caller passed an explicit --changed=<ref>", () => {
    const plain = planTestRun({
      mode: "changed",
      extraArgs: [],
      cpus: 8,
      browser: "chrome",
      timingsPath: "test/timings.json",
    });
    expect(plain).toEqual({
      needsBrowser: true,
      needsPrebuilt: true,
      args: ["test", "--changed", "--parallel=6", "--timings=test/timings.json"],
    });

    const withRef = planTestRun({
      mode: "changed",
      extraArgs: ["--changed=origin/main"],
      cpus: 8,
      browser: "chrome",
      timingsPath: "test/timings.json",
    });
    expect(withRef.args).toEqual([
      "test",
      "--parallel=6",
      "--timings=test/timings.json",
      "--changed=origin/main",
    ]);
  });
});

describe("spawnEnv", () => {
  test("strips color-forcing env vars that bun test --parallel injects, while honoring explicit overrides", () => {
    const prevForce = process.env["FORCE_COLOR"];
    const prevCli = process.env["CLICOLOR_FORCE"];
    process.env["FORCE_COLOR"] = "1";
    process.env["CLICOLOR_FORCE"] = "1";
    try {
      const clean = spawnEnv();
      expect(clean["FORCE_COLOR"]).toBeUndefined();
      expect(clean["CLICOLOR_FORCE"]).toBeUndefined();
      expect(spawnEnv({ FORCE_COLOR: "0" })["FORCE_COLOR"]).toBe("0");
    } finally {
      if (prevForce === undefined) delete process.env["FORCE_COLOR"];
      else process.env["FORCE_COLOR"] = prevForce;
      if (prevCli === undefined) delete process.env["CLICOLOR_FORCE"];
      else process.env["CLICOLOR_FORCE"] = prevCli;
    }
  });
});

test("a browser asked for and missing is an error, as skipping every test would look like a pass", () => {
  expect(() => e2eBrowser({ E2E_BROWSER: "safari" })).toThrow("chrome, firefox or webkit");
  const missing = spawnSync("bun", ["-e", 'require("@scripts/e2e-browser").e2eBrowser()'], {
    cwd: ROOT,
    env: { ...process.env, E2E_BROWSER: "webkit", PLAYWRIGHT_BROWSERS_PATH: "/nonexistent" },
  });
  expect(missing.stderr.toString()).toContain("bunx playwright-core install webkit");
  expect(missing.status).toBe(1);
});
