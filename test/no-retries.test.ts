import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { retriedTests } from "@test/retry-options";
import { Glob } from "bun";

const ROOT = join(import.meta.dir, "..");
const FLAKE_WORKFLOW = ".github/workflows/flakes.yml";
const RETRY_FLAG = ["--", "retry"].join("");
const RERUN_FLAG = ["--rerun", "each"].join("-");

/** Finds any retry options or flags forbidden outside the scheduled flake workflow. */
export function findRetryViolations(path: string, content: string): string[] {
  const issues: string[] = [];
  // Parsing every test file takes longer than looking for the word first.
  if (path.startsWith("test/") && /\.(ts|tsx)$/.test(path) && content.includes("retry"))
    for (const call of retriedTests(path, content))
      issues.push(`${path} gives a test a retry option: ${call.split("\n")[0]}`);
  if (path === "bunfig.toml" && /^\s*retry\s*=/m.test(content))
    issues.push(`${path} sets retry in bunfig.toml`);
  if (content.includes(RETRY_FLAG)) issues.push(`${path} passes ${RETRY_FLAG}`);
  if (path !== FLAKE_WORKFLOW && content.includes(RERUN_FLAG))
    issues.push(`${path} passes ${RERUN_FLAG} outside ${FLAKE_WORKFLOW}`);
  return issues;
}

const scan = (patterns: string[]) => {
  const found = new Set<string>();
  for (const pattern of patterns)
    for (const file of new Glob(pattern).scanSync({ cwd: ROOT })) found.add(file);
  return [...found].toSorted();
};

describe("no retries", () => {
  const checked = scan([
    "package.json",
    "bunfig.toml",
    ".github/workflows/*.{yml,yaml}",
    "scripts/**/*.{ts,sh}",
    "test/**/*.{ts,tsx}",
  ]);

  test("every test file, script, config, and workflow avoids retries", () => {
    const violations = checked.flatMap((file) =>
      findRetryViolations(file, readFileSync(join(ROOT, file), "utf8")),
    );
    expect(violations).toEqual([]);
  });

  test("a test or a group that retries is caught, however it is written", () => {
    for (const source of [
      'test("x", () => {}, { retry: 2 });',
      'test("x", { timeout: 5000, retry: 1 }, () => {});',
      'it("x", () => {}, { "retry": 1 });',
      'describe("x", () => { test("y", () => {}, { retry: 1 }); });',
      'describeE2E("x", { retry: 1 }, () => {});',
      'testIn("chrome")("x", () => {}, { retry: 1 });',
      'test.each([1])("x", () => {}, { retry: 1 });',
      'test.skipIf(slow)("x", () => {}, { retry: times });',
      'import { test as check } from "bun:test"; check("x", () => {}, { retry: 1 });',
      'const often = { retry: 3 } as const; test("x", () => {}, often);',
      'const often = { retry: 3 }; test("x", () => {}, { ...often, timeout: 5 });',
    ])
      expect([source, findRetryViolations("test/a.test.ts", source)]).toEqual([
        source,
        [expect.stringContaining("gives a test a retry option")],
      ]);
  });

  test("a retry that isn't a test's own is left alone", () => {
    for (const source of [
      'test("x", () => client.query({ retry: 2 }), { timeout: 5 });',
      'test("x", () => {}, { retry: 0 });',
      'test("x", () => {}, { retry: false });',
      'test("retry: 2", () => {}); // { retry: 2 }',
      "const often = { retry: 3 }; client.query(often);",
      "testServer({ retry: 2 });",
    ])
      expect([source, findRetryViolations("test/a.test.ts", source)]).toEqual([source, []]);
  });

  test("the flags and the settings that retry are caught outside the flake workflow", () => {
    expect(findRetryViolations("bunfig.toml", "retry = 2\n")).toHaveLength(1);
    expect(findRetryViolations("package.json", `"test": "bun test ${RETRY_FLAG}=2"`)).toHaveLength(
      1,
    );
    expect(
      findRetryViolations(".github/workflows/ci.yml", `run: bun test ${RERUN_FLAG} 5`),
    ).toHaveLength(1);
    expect(findRetryViolations(FLAKE_WORKFLOW, `run: bun test ${RERUN_FLAG} 5`)).toEqual([]);
  });
});
