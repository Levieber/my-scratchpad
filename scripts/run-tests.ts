// Runs `bun test` in parallel with a single shared PWA production build and shared Chromium
// server for e2e workers, avoiding per-worker rebuilds and per-file Chrome cold launches.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";

import { chromium } from "playwright-core";

import { buildInfo, web } from "./builds";
import { findChrome } from "./chrome";

export type TestMode = "all" | "e2e" | "changed";

export type TestPlan = {
  needsBrowser: boolean;
  needsPrebuilt: boolean;
  args: string[];
};

const DEFAULT_TIMINGS = "test/timings.json";
// Cap concurrent browser workers so Chromium doesn't thrash CPU/focus on high-core hosts.
const MAX_BROWSER_WORKERS = 6;

const hasFlag = (args: string[], flag: string) =>
  args.some((arg) => arg === flag || arg.startsWith(`${flag}=`));

/** Plans the `bun test` invocation and shared e2e fixtures for `mode`. */
export function planTestRun({
  mode,
  extraArgs,
  cpus,
  chrome,
  timingsPath,
}: {
  mode: TestMode;
  extraArgs: string[];
  cpus: number;
  chrome: string | null;
  timingsPath: string | null;
}): TestPlan {
  const args = ["test"];
  if (mode === "e2e") args.push("test/e2e");
  if (mode === "changed" && !hasFlag(extraArgs, "--changed")) args.push("--changed");
  if (!hasFlag(extraArgs, "--parallel")) {
    const workers = Math.max(1, Math.min(cpus, MAX_BROWSER_WORKERS));
    args.push(`--parallel=${workers}`);
  }
  if (timingsPath && !hasFlag(extraArgs, "--timings")) {
    args.push(`--timings=${timingsPath}`);
  }
  args.push(...extraArgs);
  const needsE2E = chrome !== null;
  return { needsBrowser: needsE2E, needsPrebuilt: needsE2E, args };
}

async function run(mode: TestMode, extraArgs: string[]): Promise<number> {
  const chrome = findChrome();
  const timingsPath = existsSync(DEFAULT_TIMINGS) ? DEFAULT_TIMINGS : null;
  const plan = planTestRun({
    mode,
    extraArgs,
    cpus: availableParallelism(),
    chrome,
    timingsPath,
  });

  let createdPrebuilt: string | null = null;
  let browserServer: Awaited<ReturnType<typeof chromium.launchServer>> | null = null;
  const env: Record<string, string | undefined> = { ...process.env };

  try {
    if (plan.needsPrebuilt && !env["E2E_PREBUILT_DIR"]) {
      const dir = mkdtempSync(join(tmpdir(), "pad-e2e-web-"));
      createdPrebuilt = dir;
      // Same production build `test/e2e/support.ts` builds on demand: checkout commit, not PAD_COMMIT.
      const build = await Bun.build(web(dir, buildInfo({})));
      if (!build.success) throw new AggregateError(build.logs, "the PWA didn't build");
      env["E2E_PREBUILT_DIR"] = dir;
    }

    if (plan.needsBrowser && !env["E2E_BROWSER_WS"] && chrome) {
      // Scrollbars drawn, matching `test/e2e/support.ts` (needed by `test/e2e/scroll.test.ts`).
      browserServer = await chromium.launchServer({
        executablePath: chrome,
        ignoreDefaultArgs: ["--hide-scrollbars"],
      });
      env["E2E_BROWSER_WS"] = browserServer.wsEndpoint();
    }

    const proc = Bun.spawn(["bun", ...plan.args], {
      env,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    });
    const forward = (signal: NodeJS.Signals) => proc.kill(signal);
    process.on("SIGINT", forward);
    process.on("SIGTERM", forward);
    try {
      return await proc.exited;
    } finally {
      process.off("SIGINT", forward);
      process.off("SIGTERM", forward);
    }
  } finally {
    await browserServer?.close().catch(() => {});
    if (createdPrebuilt) rmSync(createdPrebuilt, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [rawMode, ...extraArgs] = process.argv.slice(2);
  if (rawMode !== "all" && rawMode !== "e2e" && rawMode !== "changed") {
    console.error("usage: bun scripts/run-tests.ts <all|e2e|changed> [...bun test args]");
    process.exit(1);
  }
  process.exit(await run(rawMode, extraArgs));
}
