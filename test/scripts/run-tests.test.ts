import { describe, expect, test } from "bun:test";

import { planTestRun } from "@scripts/run-tests";
import { spawnEnv } from "@test/support";

describe("planTestRun", () => {
  test("e2e runs test/e2e in parallel with timings and shared browser fixtures when Chrome exists", () => {
    const plan = planTestRun({
      mode: "e2e",
      extraArgs: [],
      cpus: 12,
      chrome: "/usr/bin/google-chrome",
      timingsPath: "test/timings.json",
    });
    expect(plan).toEqual({
      needsBrowser: true,
      needsPrebuilt: true,
      args: ["test", "test/e2e", "--parallel=6", "--timings=test/timings.json"],
    });
  });

  test("all runs the full suite in parallel with timings and shared browser fixtures when Chrome exists", () => {
    const plan = planTestRun({
      mode: "all",
      extraArgs: [],
      cpus: 12,
      chrome: "/usr/bin/google-chrome",
      timingsPath: "test/timings.json",
    });
    expect(plan).toEqual({
      needsBrowser: true,
      needsPrebuilt: true,
      args: ["test", "--parallel=6", "--timings=test/timings.json"],
    });
  });

  test("skips shared browser fixtures when Chrome is unavailable", () => {
    const plan = planTestRun({
      mode: "all",
      extraArgs: [],
      cpus: 8,
      chrome: null,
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
      chrome: "/usr/bin/google-chrome",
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
      chrome: "/usr/bin/google-chrome",
      timingsPath: "test/timings.json",
    });
    expect(custom.args).toEqual(["test", "test/e2e", "--parallel=3", "--timings=/tmp/custom.json"]);
  });

  test("omits --timings when no timings file is provided", () => {
    const plan = planTestRun({
      mode: "e2e",
      extraArgs: [],
      cpus: 4,
      chrome: "/usr/bin/google-chrome",
      timingsPath: null,
    });
    expect(plan.args).toEqual(["test", "test/e2e", "--parallel=4"]);
  });

  test("changed adds --changed unless the caller passed an explicit --changed=<ref>", () => {
    const plain = planTestRun({
      mode: "changed",
      extraArgs: [],
      cpus: 8,
      chrome: "/usr/bin/google-chrome",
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
      chrome: "/usr/bin/google-chrome",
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
