import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ACROSS_BROWSERS, e2eBrowser } from "@scripts/e2e-browser";
import {
  cleanTemporaryFolders,
  pidNamespace,
  planTestRun,
  type TestMode,
  TIMINGS,
  warmBrowser,
} from "@scripts/run-tests";
import { ROOT, spawnEnv } from "@test/support";

const plan = (mode: TestMode, extraArgs: string[] = [], browser: string | null = "chrome") =>
  planTestRun({ mode, extraArgs, cpus: 4, browser });
const SAVED = [`--timings=${TIMINGS}`, "--update-timings"];

describe("planTestRun", () => {
  test("every run reads how long files took and saves it for the next, so nobody has to", () => {
    expect(plan("e2e").args).toEqual(["test", "test/e2e", "--parallel=4", ...SAVED]);
    expect(plan("all").args).toEqual(["test", "--parallel=4", ...SAVED]);
    expect(plan("changed").args).toEqual(["test", "--changed", "--parallel=4", ...SAVED]);
    expect(plan("unit").args).toEqual([
      "test",
      "--path-ignore-patterns=test/e2e/**",
      "--parallel=4",
      ...SAVED,
    ]);
  });

  test("a run of some tests, or in another browser, saves no time a whole file would be taken for", () => {
    for (const args of [
      plan("unit", ["-t", "contrast"]).args,
      plan("unit", ["--test-name-pattern=contrast"]).args,
      plan("e2e", [], "webkit").args,
    ])
      expect(args).not.toContain("--update-timings");
  });

  test("another browser runs the files where browsers differ, each of which exists", async () => {
    expect(plan("e2e", [], "webkit").args).toEqual([
      "test",
      ...ACROSS_BROWSERS,
      "--parallel=2",
      `--timings=${TIMINGS}`,
    ]);
    // `bun test` runs the others without a word when one is gone.
    for (const file of ACROSS_BROWSERS)
      expect([file, await Bun.file(join(ROOT, file)).exists()]).toEqual([file, true]);
  });

  test("only a run with browser tests, and a browser for them, builds the PWA", () => {
    expect(plan("e2e").needsPrebuilt).toBe(true);
    expect(plan("all", [], null).needsPrebuilt).toBe(false);
    expect(plan("unit").needsPrebuilt).toBe(false);
  });

  test("only WebKit is shared by the files, and not when no test needs a browser", () => {
    const shared = (mode: TestMode, browser: string | null) =>
      plan(mode, [], browser).sharesBrowser;
    expect(["chrome", "firefox", "webkit", null].map((name) => shared("e2e", name))).toEqual([
      false,
      false,
      true,
      false,
    ]);
    expect(shared("unit", "webkit")).toBe(false);
  });

  test("an unshared browser is warmed once before parallel workers start", () => {
    const warmed = (mode: TestMode, browser: string | null) => plan(mode, [], browser).warmsBrowser;
    expect(["chrome", "firefox", "webkit", null].map((name) => warmed("e2e", name))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(warmed("unit", "chrome")).toBe(false);
    expect(warmed("all", "chrome")).toBe(true);
    expect(warmed("changed", "chrome")).toBe(true);
  });

  test("the one WebKit gets two files at once at most, as it opens each page slower with more", () => {
    const workers = (cpus: number) =>
      planTestRun({ mode: "e2e", extraArgs: [], cpus, browser: "webkit" }).args;
    expect(workers(1)).toContain("--parallel=1");
    for (const cpus of [2, 4, 12]) expect(workers(cpus)).toContain("--parallel=2");
    expect(plan("e2e", [], "firefox").args).toContain("--parallel=4");
    expect(plan("unit", [], "webkit").args).toContain("--parallel=4");
  });

  test("what the caller asks for is passed on, in the place of the runner's own", () => {
    expect(plan("e2e", ["--shard=2/4"]).args).toEqual([
      "test",
      "test/e2e",
      "--parallel=4",
      ...SAVED,
      "--shard=2/4",
    ]);
    expect(plan("e2e", ["--parallel=3", "--timings=/tmp/custom.json"]).args).toEqual([
      "test",
      "test/e2e",
      "--parallel=3",
      "--timings=/tmp/custom.json",
    ]);
    expect(plan("changed", ["--changed=origin/main"]).args).toEqual([
      "test",
      "--parallel=4",
      ...SAVED,
      "--changed=origin/main",
    ]);
    expect(plan("e2e", ["test/e2e/navigation.test.ts"]).args).toEqual([
      "test",
      "--parallel=4",
      ...SAVED,
      "test/e2e/navigation.test.ts",
    ]);
    expect(plan("e2e", ["--bail", "test/e2e/navigation.test.ts"]).args).toEqual([
      "test",
      "--parallel=4",
      ...SAVED,
      "--bail",
      "test/e2e/navigation.test.ts",
    ]);
    expect(plan("e2e", ["-t", "contrast"]).args).toEqual([
      "test",
      "test/e2e",
      "--parallel=4",
      `--timings=${TIMINGS}`,
      "-t",
      "contrast",
    ]);
    expect(plan("e2e", ["--files-from=list.txt"]).args).toEqual([
      "test",
      "--parallel=4",
      ...SAVED,
      "--files-from=list.txt",
    ]);
  });

  test("a machine with many cores keeps some free, as two files on one core run into time limits", () => {
    const workers = (mode: TestMode) => (cpus: number) =>
      planTestRun({ mode, extraArgs: [], cpus, browser: "chrome" }).args[2];
    expect([2, 4, 12].map(workers("unit"))).toEqual([
      "--parallel=2",
      "--parallel=4",
      "--parallel=8",
    ]);
    expect([2, 4, 12].map(workers("e2e"))).toEqual([
      "--parallel=2",
      "--parallel=4",
      "--parallel=6",
    ]);
  });
});

describe("warmBrowser", () => {
  test("launches the browser, opens and closes a page, and closes the browser", async () => {
    const events: string[] = [];
    await warmBrowser({
      options: { headless: true },
      type: {
        launch: async (options) => {
          events.push(`launch:${JSON.stringify(options)}`);
          return {
            newPage: async () => {
              events.push("newPage");
              return { close: async () => void events.push("page.close") };
            },
            close: async () => void events.push("browser.close"),
          };
        },
      },
    });
    expect(events).toEqual(['launch:{"headless":true}', "newPage", "page.close", "browser.close"]);
  });

  test("closes the browser even when opening the page fails", async () => {
    let closed = false;
    await expect(
      warmBrowser({
        options: {},
        type: {
          launch: async () => ({
            newPage: async () => {
              throw new Error("boom");
            },
            close: async () => {
              closed = true;
            },
          }),
        },
      }),
    ).rejects.toThrow("boom");
    expect(closed).toBe(true);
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

describe("a run's temporary files", () => {
  const dir = mkdtempSync(join(tmpdir(), "pad-run-tests-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /** A real run whose only test leaves a file, and what is in the temporary folder after it. */
  const leftBy = (name: string, outcome: string) => {
    const file = join(dir, `${name}.test.ts`);
    const parent = join(dir, name);
    writeFileSync(
      file,
      `import { expect, test } from "bun:test";
       import { mkdtempSync } from "node:fs";
       import { tmpdir } from "node:os";
       import { join } from "node:path";
       test("leaves a folder", () => {
         expect(mkdtempSync(join(tmpdir(), "left-"))).toStartWith(${JSON.stringify(parent)});
         ${outcome}
       });`,
    );
    mkdirSync(parent, { recursive: true });
    // Of a run that was killed, and of one that is still going: this one.
    const ns = pidNamespace();
    const ended = Bun.spawnSync(["true"]).pid;
    for (const pid of [ended, process.pid])
      mkdirSync(join(parent, `pad-tests-${ns}-${pid}-abcdef`));
    // Of a live run in another PID namespace (e.g. host vs sandbox): its PID isn't visible here.
    mkdirSync(join(parent, "pad-tests-other-999999-abcdef"));
    const { status, stderr } = spawnSync(
      process.execPath,
      ["scripts/run-tests.ts", "unit", file, "--timings=node_modules/.cache/none.json"],
      { cwd: ROOT, env: spawnEnv({ TMPDIR: parent }), encoding: "utf8" },
    );
    return { status, stderr, left: readdirSync(parent).toSorted() };
  };

  test.each([
    ["passes", "", 0],
    ["fails", "expect(1).toBe(2);", 1],
  ])("are gone when it %s, with those of a run that was killed", (name, outcome, status) => {
    const ns = pidNamespace();
    expect(leftBy(name, outcome)).toMatchObject({
      status,
      stderr: expect.stringContaining("Ran 1 test"),
      left: [`pad-tests-${ns}-${process.pid}-abcdef`, "pad-tests-other-999999-abcdef"].toSorted(),
    });
  });

  test("a folder from another PID namespace is kept while fresh and swept once stale", () => {
    const parent = mkdtempSync(join(dir, "foreign-"));
    const fresh = join(parent, "pad-tests-other-999999-fresh1");
    const stale = join(parent, "pad-tests-other-999999-stale1");
    const unscopedFresh = join(parent, "pad-tests-999999-fresh2");
    const unscopedStale = join(parent, "pad-tests-999999-stale2");
    for (const path of [fresh, stale, unscopedFresh, unscopedStale]) mkdirSync(path);
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    utimesSync(stale, old, old);
    utimesSync(unscopedStale, old, old);

    cleanTemporaryFolders(parent, { ns: "mine", alive: () => false });
    expect(readdirSync(parent).toSorted()).toEqual([
      "pad-tests-999999-fresh2",
      "pad-tests-other-999999-fresh1",
    ]);
  });
});
