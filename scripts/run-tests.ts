// Runs `bun test` in parallel, slowest files first, as each run saves how long every file took for
// the next one. The browser tests share one production build of the PWA.
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
} from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { artifactsDir } from "@test/e2e/failure-context";
import { $ } from "bun";
import type { BrowserServer } from "playwright-core";

import { buildInfo, web } from "./builds";
import { requireBun } from "./check-bun";
import { ACROSS_BROWSERS, type E2EBrowser, e2eBrowser } from "./e2e-browser";
import { hearCancelledLoads } from "./playwright-engine";

const MODES = ["all", "unit", "e2e", "changed"] as const;
export type TestMode = (typeof MODES)[number];

export type TestPlan = {
  /** Whether every file uses one browser, rather than one of its own (test/e2e/browser.ts). */
  sharesBrowser: boolean;
  /**
   * Whether the runner opens and closes the browser once before spawning `bun test`: on a cold
   * machine, parallel workers faulting the binary and building fontconfig's cache at once can
   * exceed a file's 30 s `beforeAll` limit.
   */
  warmsBrowser: boolean;
  needsPrebuilt: boolean;
  args: string[];
};

/** This checkout's own, out of git: CI fills it from the last nightly run (.github/workflows/ci.yml). */
export const TIMINGS = "node_modules/.cache/test-timings.json";

const hasFlag = (args: string[], ...flags: string[]) =>
  args.some((arg) => flags.some((flag) => arg === flag || arg.startsWith(`${flag}=`)));

// `bun test` flags that require and consume the following argument when written without `=`.
// Optional-value flags (`--bail`, `--changed`, `--isolate`, `--parallel`) take a value only via `=`.
const VALUE_FLAGS = new Set([
  "-r",
  "-t",
  "--coverage-dir",
  "--coverage-reporter",
  "--environment",
  "--files-from",
  "--globals",
  "--max-concurrency",
  "--parallel-delay",
  "--path-ignore-patterns",
  "--preload",
  "--reporter",
  "--reporter-junit-suites",
  "--reporter-outfile",
  "--seed",
  "--shard",
  "--test-name-pattern",
  "--timeout",
  "--timings",
]);

function hasPositional(args: string[]) {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--") return i + 1 < args.length;
    if (VALUE_FLAGS.has(arg)) {
      i++;
      continue;
    }
    if (!arg.startsWith("-")) return true;
  }
  return false;
}

/**
 * How many files run at once. With more than four threads, not one on each: two on one core slow
 * each other, and a test then runs into its time limit. A browser keeps more than one thread busy.
 */
const workersFor = (cpus: number, withBrowser: boolean) =>
  cpus <= 4 ? cpus : Math.ceil(cpus * (withBrowser ? 1 / 2 : 2 / 3));

/** How many files share one browser at once: with more, each page opens slower for all of them. */
const SHARING = 2;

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
  // WebKit, opened for each file, now and then never finishes closing on CI's machines.
  const sharesBrowser = withBrowser && browser === "webkit";
  const warmsBrowser = withBrowser && !sharesBrowser;
  const workers = workersFor(cpus, withBrowser);
  const args = ["test"];
  const hasTarget = hasPositional(extraArgs) || hasFlag(extraArgs, "--files-from");
  if (mode === "e2e" && !hasTarget) args.push(...(other ? ACROSS_BROWSERS : ["test/e2e"]));
  if (mode === "unit") args.push("--path-ignore-patterns=test/e2e/**");
  if (mode === "changed" && !hasFlag(extraArgs, "--changed")) args.push("--changed");
  if (!hasFlag(extraArgs, "--parallel"))
    args.push(`--parallel=${sharesBrowser ? Math.min(workers, SHARING) : workers}`);
  if (!hasFlag(extraArgs, "--timings")) {
    args.push(`--timings=${TIMINGS}`);
    // Not what says little of a whole file in Chrome: some of its tests, or another browser.
    if (!other && !hasFlag(extraArgs, "-t", "--test-name-pattern")) args.push("--update-timings");
  }
  args.push(...extraArgs);
  return { sharesBrowser, warmsBrowser, needsPrebuilt: withBrowser, args };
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

const isRunning = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    // Someone else's may not be signalled, and is running all the same.
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
};

/**
 * Never the reason a run fails: what a process that is still ending writes back goes with the next
 * run, and another person's folder, on a computer with several, is theirs to delete.
 */
function deleteFolder(path: string) {
  try {
    rmSync(path, { recursive: true, force: true });
  } catch (error) {
    console.error(`left ${path}: ${(error as Error).message}`);
  }
}

/**
 * The Linux PID namespace id (`4026532218`), or `"local"` elsewhere. Runs in different PID
 * namespaces (such as a sandbox and the host) can share `/tmp` while seeing different PIDs, so
 * `process.kill(pid, 0)` in one reports `ESRCH` for a live process in the other.
 */
export function pidNamespace(): string {
  try {
    return /\[(\d+)\]/.exec(readlinkSync("/proc/self/ns/pid"))?.[1] ?? "local";
  } catch {
    return "local";
  }
}

/** A folder from another PID namespace is swept only once old enough that no run still uses it. */
const FOREIGN_STALE_MS = 60 * 60 * 1000;

/**
 * Removes temporary folders left by killed runs in `parent`. Same-namespace folders are swept as
 * soon as their PID is gone; folders from another PID namespace (or with no namespace) are kept
 * until older than `FOREIGN_STALE_MS`, so a sandboxed run never deletes a live host run's folder.
 */
export function cleanTemporaryFolders(
  parent: string,
  {
    ns = pidNamespace(),
    alive = isRunning,
    now = Date.now(),
  }: { ns?: string; alive?: (pid: number) => boolean; now?: number } = {},
) {
  for (const name of readdirSync(parent)) {
    const namespaced = /^pad-tests-([^-]+)-(\d+)-/.exec(name);
    const unscoped = namespaced ? null : /^pad-tests-(\d+)-/.exec(name);
    if (!namespaced && !unscoped) continue;
    const path = join(parent, name);
    if (namespaced && namespaced[1] === ns) {
      if (!alive(Number(namespaced[2]))) deleteFolder(path);
      continue;
    }
    try {
      if (now - statSync(path).mtimeMs > FOREIGN_STALE_MS) deleteFolder(path);
    } catch {
      // Already removed by its own run.
    }
  }
}

/**
 * The run's own temporary folder, named after its PID namespace and process. A test that is killed
 * deletes nothing, and a folder shared by all the files has no last one to delete it, so the run
 * deletes them all. A run that is killed itself leaves its folder to a later one, which deletes it.
 */
function temporaryFolder() {
  const parent = tmpdir();
  const ns = pidNamespace();
  cleanTemporaryFolders(parent, { ns });
  return mkdtempSync(join(parent, `pad-tests-${ns}-${process.pid}-`));
}

type LaunchableBrowser = {
  options: E2EBrowser["options"];
  type: {
    launch: (options: E2EBrowser["options"]) => Promise<{
      newPage: () => Promise<{ close: () => Promise<unknown> }>;
      close: () => Promise<unknown>;
    }>;
  };
};

/**
 * Opens and closes the browser once before parallel workers start, so its binary and libraries
 * are paged in and its fontconfig cache is built once outside any test's `beforeAll` limit.
 */
export async function warmBrowser(browser: LaunchableBrowser) {
  const first = await browser.type.launch(browser.options);
  try {
    await (await first.newPage()).close();
  } finally {
    await first.close();
  }
}

async function launchSharedBrowser(browser: E2EBrowser): Promise<BrowserServer> {
  // The shared one is out of reach once started; what one opened here changes holds for it too.
  const first = await browser.type.launch(browser.options);
  try {
    await hearCancelledLoads(first);
  } finally {
    await first.close();
  }
  return browser.type.launchServer(browser.options);
}

async function run(mode: TestMode, extraArgs: string[]): Promise<number> {
  const browser = mode === "unit" ? null : e2eBrowser();
  const plan = planTestRun({
    mode,
    extraArgs,
    cpus: availableParallelism(),
    browser: browser?.name ?? null,
  });
  await readyTimings(TIMINGS);

  const temporary = temporaryFolder();
  let browserServer: BrowserServer | null = null;
  const env: Record<string, string | undefined> = {
    ...process.env,
    // Read after the run, so not in the folder that goes with it.
    E2E_ARTIFACTS_DIR: artifactsDir(),
    TMPDIR: temporary,
    TEMP: temporary,
    TMP: temporary,
  };

  try {
    const tasks: Promise<unknown>[] = [];
    if (plan.needsPrebuilt && !env["E2E_PREBUILT_DIR"]) {
      const dir = join(temporary, "web");
      // Same production build `test/e2e/support.ts` builds on demand: checkout commit, not PAD_COMMIT.
      tasks.push(
        Bun.build(web(dir, buildInfo({}))).then((build) => {
          if (!build.success) throw new AggregateError(build.logs, "the PWA didn't build");
          env["E2E_PREBUILT_DIR"] = dir;
        }),
      );
    }

    // Its screens are drawn in Chrome (test/e2e/raycast.test.ts), from packages with a lockfile of their own.
    if (browser?.name === "chrome")
      tasks.push($`bun install --cwd integrations/apps/raycast --frozen-lockfile`.quiet());

    if (plan.warmsBrowser && browser) tasks.push(warmBrowser(browser));

    const shared = plan.sharesBrowser && browser ? launchSharedBrowser(browser) : null;
    const [results, sharedResult] = await Promise.all([
      Promise.allSettled(tasks),
      shared ? Promise.allSettled([shared]).then(([r]) => r) : null,
    ]);
    if (sharedResult?.status === "fulfilled") {
      browserServer = sharedResult.value;
      env["E2E_BROWSER_WS"] = browserServer.wsEndpoint();
    }
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failed) throw failed.reason;
    if (sharedResult?.status === "rejected") throw sharedResult.reason;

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
    deleteFolder(temporary);
  }
}

if (import.meta.main) {
  requireBun();
  const [given, ...extraArgs] = process.argv.slice(2);
  const mode = MODES.find((name) => name === given);
  if (!mode) {
    console.error(`usage: bun scripts/run-tests.ts <${MODES.join("|")}> [...bun test args]`);
    process.exit(1);
  }
  process.exit(await run(mode, extraArgs));
}
