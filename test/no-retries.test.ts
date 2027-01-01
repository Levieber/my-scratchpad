import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "..");
const FLAKE_WORKFLOW = ".github/workflows/flakes.yml";
const RETRY_FLAG = ["--", "retry"].join("");
const RERUN_FLAG = ["--rerun", "each"].join("-");

/** Strips line/block comments and quoted strings so prose or regex literals don't trip the scan. */
function stripCommentsAndStrings(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, " ");
}

/** Finds any retry options or flags forbidden outside the scheduled flake workflow. */
export function findRetryViolations(path: string, content: string): string[] {
  const issues: string[] = [];
  if (path.startsWith("test/") && /\.(ts|tsx)$/.test(path)) {
    const code = stripCommentsAndStrings(content);
    // `false` and `0` turn retries off, as a query of TanStack Query in a test does.
    if (/(?:\{|,)\s*retry\s*:(?!\s*(?:false|0)\s*[,}])/.test(code))
      issues.push(`${path} uses a test retry option`);
  }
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

  test("the scanner catches retry options and flags while ignoring prose", () => {
    expect(
      findRetryViolations("test/a.test.ts", 'test("x", () => {}, { retry: 2 });'),
    ).toHaveLength(1);
    expect(
      findRetryViolations("test/a.test.ts", 'test("x", () => {}, { timeout: 5000, retry: 1 });'),
    ).toHaveLength(1);
    for (const on of ["true", "0.5", "0 || 2", "falsey", "retries"])
      expect(findRetryViolations("test/a.test.ts", `query({ retry: ${on} });`)).toHaveLength(1);
    for (const off of ["{ retry: false }", "{ retry: 0, x }", "{ x, retry: false, }"])
      expect(findRetryViolations("test/a.test.ts", `query(${off});`)).toEqual([]);
    expect(findRetryViolations("test/a.test.ts", 'test("safe to retry", () => {});')).toEqual([]);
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
