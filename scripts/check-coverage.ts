#!/usr/bin/env bun
// Enforces the non-e2e aggregate coverage floor from Bun's lcov report.
// Bun's built-in `coverageThreshold` checks every file individually (including subprocess-tested
// CLI/MCP entrypoints), so we filter browser/test/script files in bunfig.toml and check the total here.
import { readFileSync } from "node:fs";

/** Measured non-e2e baseline rounded down to whole percents; only ever raised, never lowered silently. */
export const COVERAGE_FLOOR = {
  lines: 96,
  functions: 91,
};

export type CoverageTotals = {
  linesHit: number;
  linesTotal: number;
  linesPct: number;
  funcsHit: number;
  funcsTotal: number;
  funcsPct: number;
};

/** Sums hit/total lines and functions from an LCOV report string. */
export function parseLcov(text: string): CoverageTotals {
  let linesHit = 0;
  let linesTotal = 0;
  let funcsHit = 0;
  let funcsTotal = 0;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("LH:")) linesHit += Number(line.slice(3));
    else if (line.startsWith("LF:")) linesTotal += Number(line.slice(3));
    else if (line.startsWith("FNH:")) funcsHit += Number(line.slice(4));
    else if (line.startsWith("FNF:")) funcsTotal += Number(line.slice(4));
  }
  return {
    linesHit,
    linesTotal,
    linesPct: linesTotal > 0 ? (linesHit / linesTotal) * 100 : 0,
    funcsHit,
    funcsTotal,
    funcsPct: funcsTotal > 0 ? (funcsHit / funcsTotal) * 100 : 0,
  };
}

/** Verifies measured line and function percentages meet `floor`. */
export function checkCoverage(
  totals: CoverageTotals,
  floor: { lines: number; functions: number } = COVERAGE_FLOOR,
) {
  const failures: string[] = [];
  if (totals.linesTotal === 0 || totals.linesPct < floor.lines)
    failures.push(`lines ${totals.linesPct.toFixed(2)}% is below the ${floor.lines}% floor`);
  if (totals.funcsTotal === 0 || totals.funcsPct < floor.functions)
    failures.push(
      `functions ${totals.funcsPct.toFixed(2)}% is below the ${floor.functions}% floor`,
    );
  return { ok: failures.length === 0, failures };
}

if (import.meta.main) {
  const path = process.argv[2] ?? "coverage/lcov.info";
  const totals = parseLcov(readFileSync(path, "utf8"));
  const result = checkCoverage(totals);
  console.log(
    `Coverage: lines ${totals.linesPct.toFixed(2)}% (${totals.linesHit}/${totals.linesTotal}, floor ${COVERAGE_FLOOR.lines}%), functions ${totals.funcsPct.toFixed(2)}% (${totals.funcsHit}/${totals.funcsTotal}, floor ${COVERAGE_FLOOR.functions}%)`,
  );
  if (!result.ok) {
    console.error(
      `Coverage check failed: ${result.failures.join("; ")}. Add tests or explain any floor change in the PR.`,
    );
    process.exit(1);
  }
}
