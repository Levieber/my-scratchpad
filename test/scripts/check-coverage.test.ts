import { describe, expect, test } from "bun:test";

import { checkCoverage, COVERAGE_FLOOR, parseLcov } from "@scripts/check-coverage";

const SAMPLE_LCOV = `TN:
SF:src/app/server/routes.ts
FNF:10
FNH:9
LF:100
LH:95
end_of_record
SF:src/modules/search/domain/query.ts
FNF:5
FNH:5
LF:50
LH:50
end_of_record
`;

describe("parseLcov", () => {
  test("sums lines and functions across all records", () => {
    expect(parseLcov(SAMPLE_LCOV)).toEqual({
      linesHit: 145,
      linesTotal: 150,
      linesPct: (145 / 150) * 100,
      funcsHit: 14,
      funcsTotal: 15,
      funcsPct: (14 / 15) * 100,
    });
  });

  test("handles empty input without dividing by zero", () => {
    expect(parseLcov("")).toEqual({
      linesHit: 0,
      linesTotal: 0,
      linesPct: 0,
      funcsHit: 0,
      funcsTotal: 0,
      funcsPct: 0,
    });
  });
});

describe("checkCoverage", () => {
  test("passes at or above the configured floor", () => {
    expect(COVERAGE_FLOOR.lines).toBeGreaterThanOrEqual(90);
    expect(COVERAGE_FLOOR.functions).toBeGreaterThanOrEqual(85);
    expect(checkCoverage(parseLcov(SAMPLE_LCOV), { lines: 96, functions: 93 })).toEqual({
      ok: true,
      failures: [],
    });
  });

  test("fails when either lines or functions drops below the floor", () => {
    const totals = parseLcov(SAMPLE_LCOV);
    const lowLines = checkCoverage(totals, { lines: 97, functions: 93 });
    expect(lowLines.ok).toBe(false);
    expect(lowLines.failures[0]).toContain("lines");

    const lowFuncs = checkCoverage(totals, { lines: 96, functions: 94 });
    expect(lowFuncs.ok).toBe(false);
    expect(lowFuncs.failures[0]).toContain("functions");
  });
});
