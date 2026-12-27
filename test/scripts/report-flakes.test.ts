import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  createArgs,
  failuresIn,
  formatBody,
  formatComment,
  parseFailures,
  planIssueAction,
  readFailures,
} from "@scripts/report-flakes";

import { parseYaml } from "@/shared/server/yaml";

const SAMPLE_LOG = `
bun test v1.4.5

test/e2e/layouts.test.ts:
✓ layouts > switches layout offline [576.42ms]
✗ layouts > board: the keyboard moves a note with the Move to submenu, which lands in its history [10377.18ms]
(fail) server > rejects bad tokens [12.30ms]
✗ layouts > board: the keyboard moves a note with the Move to submenu, which lands in its history [10401.00ms]
`;

describe("parseFailures", () => {
  test("extracts unique failed test names and strips durations", () => {
    expect(parseFailures(SAMPLE_LOG)).toEqual([
      "layouts > board: the keyboard moves a note with the Move to submenu, which lands in its history",
      "server > rejects bad tokens",
    ]);
  });

  test("ignores passing lines and empty logs", () => {
    expect(parseFailures("✓ all good [1.23ms]\n")).toEqual([]);
  });
});

describe("planIssueAction", () => {
  const open = [
    {
      number: 12,
      title: "Flaky test: layouts > board: the keyboard moves a note",
      body: "Failed test: `layouts > board: the keyboard moves a note with the Move to submenu, which lands in its history`",
    },
  ];

  test("comments on an existing open bug issue that names the test", () => {
    expect(
      planIssueAction(
        "layouts > board: the keyboard moves a note with the Move to submenu, which lands in its history",
        open,
      ),
    ).toEqual({ kind: "comment", issueNumber: 12 });
  });

  test("opens a new bug issue when no open bug issue names the test", () => {
    expect(planIssueAction("server > rejects bad tokens", open)).toEqual({ kind: "create" });
  });
});

const RUN_LOG = `
##[group]test/e2e/layouts.test.ts:
(pass) layouts > switches layout offline [576.42ms]
context of "board keys"
  url: http://127.0.0.1:1/?layout=board
366 |       await page.keyboard.press(key);
TimeoutError: waitFor: Timeout 10000ms exceeded.
(fail) layouts > board keys [10377.18ms]
(pass) layouts > something else [1.00ms]
error: expect(received).toBe(expected)
(fail) layouts > board keys [10001.00ms]
  ^ this test timed out after 20000ms.
`;

describe("readFailures", () => {
  test("keeps what the first failing run of a test printed, and counts its runs", () => {
    const [only, ...rest] = readFailures(RUN_LOG);
    expect(rest).toEqual([]);
    expect([only!.name, only!.count]).toEqual(["layouts > board keys", 2]);
    expect(only!.output).toStartWith('context of "board keys"');
    expect(only!.output).toContain("TimeoutError: waitFor");
    expect(only!.output).toEndWith("(fail) layouts > board keys [10377.18ms]");
    expect(only!.output).not.toContain("switches layout");
  });

  test("keeps the line saying a test timed out, and only the end of a long output", () => {
    const long = `${"x".repeat(99)}\n`.repeat(200);
    const [only] = readFailures(`${long}(fail) slow [5.00ms]\n  ^ this test timed out.\n`);
    expect(only!.output).toEndWith("^ this test timed out.");
    expect(only!.output.length).toBeLessThanOrEqual(6_000);
  });
});

// As a parallel run prints on GitHub: an annotation under each error, and every failure named
// again once all the files have run.
const CI_LOG = `
::group::test/e2e/session.test.ts:
(pass) signing in > one [1.00ms]
error: expect(received).toBe(expected)
Expected: true
::error file=test/e2e/session.test.ts,line=331::Expected: true%0AReceived: false
(fail) signing in > two [5427.97ms]

::endgroup::

1 tests failed:
(fail) signing in > two [5427.97ms]

 104 pass
 1 fail
`;

describe("readFailures on a CI log", () => {
  test("keeps the error above an annotation, and counts a run once", () => {
    const [only] = readFailures(CI_LOG);
    expect(only!.count).toBe(1);
    expect(only!.output).toStartWith("error: expect(received)");
  });
});

describe("the issue", () => {
  const failure = { name: "my > flaky test", count: 2, output: "boom ``` @someone" };
  const run = { url: "https://example.com/runs/1", runs: "5", commit: "abc1234" };

  test("carries the output in a fence it can't close, in the form work is taken from", () => {
    const body = formatBody(failure, run);
    for (const part of ["## Objective", "## Context", "## Done when", "- [ ]", "## Decisions"])
      expect(body).toContain(part);
    expect(body).toContain("~~~~text\nboom ``` @someone\n~~~~");
    expect(body).toContain("2 of 5");
    expect(body).toContain("abc1234");
    expect(body).toContain("flake-artifacts");
    expect(formatComment(failure, run)).toContain("boom");
    expect(formatComment(failure, run)).toContain(run.url);
  });

  test("is filed as a bug ready to be taken", () => {
    const args = createArgs(failure, run);
    expect(args.filter((_, i) => args[i - 1] === "--label")).toEqual(["bug", "ready"]);
  });
});

describe("failures in more than one browser", () => {
  const found = failuresIn(
    new Map([
      ["flake-logs/e2e-2.log", RUN_LOG],
      ["flake-logs/e2e-webkit.log", RUN_LOG],
    ]),
  );

  test("each browser's are counted apart, and one that isn't Chrome is named", () => {
    expect(found.map(({ name, count }) => [name, count])).toEqual([
      ["layouts > board keys", 2],
      ["layouts > board keys [webkit]", 2],
    ]);
  });

  test("an issue for one browser isn't commented on for another", () => {
    const [chrome, webkit] = found.map((f) => f.name) as [string, string];
    const open = (number: number, name: string) => ({
      number,
      title: `Flaky test: ${name}`,
      body: `- **Test:** \`${name}\``,
    });
    expect(planIssueAction(chrome, [open(1, webkit)])).toEqual({ kind: "create" });
    expect(planIssueAction(webkit, [open(1, chrome)])).toEqual({ kind: "create" });
    expect(planIssueAction(chrome, [open(1, webkit), open(2, chrome)])).toEqual({
      kind: "comment",
      issueNumber: 2,
    });
  });
});

describe("flakes workflow", () => {
  test("only files issues on scheduled runs", () => {
    const workflowPath = join(import.meta.dir, "..", "..", ".github/workflows/flakes.yml");
    const workflow = parseYaml(readFileSync(workflowPath, "utf8")) as {
      permissions?: { contents?: string; issues?: string };
      jobs: {
        report: {
          if?: string;
          permissions?: { contents?: string; issues?: string };
        };
      };
    };

    expect(workflow.jobs.report.if).toBe("failure() && github.event_name == 'schedule'");
    expect(workflow.permissions?.issues).toBeUndefined();
    expect(workflow.jobs.report.permissions?.issues).toBe("write");
  });
});
