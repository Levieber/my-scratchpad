// Runs `bun test` in parallel, slowest files first, as each run saves how long every file took for
// the next one. The browser tests share one production build of the PWA.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { buildInfo, web } from "./builds";
import { ACROSS_BROWSERS, e2eBrowser } from "./e2e-browser";

const MODES = ["all", "unit", "e2e", "changed"] as const;
export type TestMode = (typeof MODES)[number];

export type TestPlan = {
  needsPrebuilt: boolean;
  args: string[];
};

/** This checkout's own, out of git: CI fills it from the last nightly run (.github/workflows/ci.yml). */
export const TIMINGS = "node_modules/.cache/test-timings.json";

const hasFlag = (args: string[], ...flags: string[]) =>
  args.some((arg) => flags.some((flag) => arg === flag || arg.startsWith(`${flag}=`)));

/**
 * How many files run at once. With more than four threads, not one on each: two on one core slow
 * each other, and a test then runs into its time limit. A browser keeps more than one thread busy.
 */
const workersFor = (cpus: number, withBrowser: boolean) =>
  cpus <= 4 ? cpus : Math.ceil(cpus * (withBrowser ? 1 / 2 : 2 / 3));

/** Plans the `bun test` invocation and what the browser tests share for `mode`. */
export function planTestRun({
  mode,
  extraArgs,
  cpus,
  browser,
}: {
  mode: TestMode;
  extraArgs: string[];
  cpus: number;
  /** The name of the one the e2e tests run in, null when there is none. */
  browser: string | null;
}): TestPlan {
  const other = browser !== null && browser !== "chrome";
  const withBrowser = mode !== "unit" && browser !== null;
  const args = ["test"];
  if (mode === "e2e") args.push(...(other ? ACROSS_BROWSERS : ["test/e2e"]));
  if (mode === "unit") args.push("--path-ignore-patterns=test/e2e/**");
  if (mode === "changed" && !hasFlag(extraArgs, "--changed")) args.push("--changed");
  if (!hasFlag(extraArgs, "--parallel")) args.push(`--parallel=${workersFor(cpus, withBrowser)}`);
  if (!hasFlag(extraArgs, "--timings")) {
    args.push(`--timings=${TIMINGS}`);
    // Not what says little of a whole file in Chrome: some of its tests, or another browser.
    if (!other && !hasFlag(extraArgs, "-t", "--test-name-pattern")) args.push("--update-timings");
  }
  args.push(...extraArgs);
  return { needsPrebuilt: withBrowser, args };
}

/** A file Bun can read, as it refuses to run with one cut short, or with none it isn't to write. */
async function readyTimings(path: string) {
  try {
    if (JSON.parse(readFileSync(path, "utf8")).version === 1) return;
  } catch {
    // Missing or cut short: start again.
  }
  mkdirSync(dirname(path), { recursive: true });
  await Bun.write(path, JSON.stringify({ version: 1, files: {} }));
}

async function run(mode: TestMode, extraArgs: string[]): Promise<number> {
  const browser = mode === "unit" ? null : (e2eBrowser()?.name ?? null);
  const plan = planTestRun({ mode, extraArgs, cpus: availableParallelism(), browser });
  await readyTimings(TIMINGS);

  let createdPrebuilt: string | null = null;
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
    if (createdPrebuilt) rmSync(createdPrebuilt, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [given, ...extraArgs] = process.argv.slice(2);
  const mode = MODES.find((name) => name === given);
  if (!mode) {
    console.error(`usage: bun scripts/run-tests.ts <${MODES.join("|")}> [...bun test args]`);
    process.exit(1);
  }
  process.exit(await run(mode, extraArgs));
}
