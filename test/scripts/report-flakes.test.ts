import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { formatBody, formatComment, parseFailures, planIssueAction } from "@scripts/report-flakes";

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

describe("formatting", () => {
  test("includes the test name, run count, and run URL", () => {
    const body = formatBody("my > flaky test", "https://example.com/runs/1", "5");
    expect(body).toContain("my > flaky test");
    expect(body).toContain("https://example.com/runs/1");
    expect(body).toContain("5");

    const comment = formatComment("my > flaky test", "https://example.com/runs/1", "5");
    expect(comment).toContain("https://example.com/runs/1");
    expect(comment).toContain("5");
  });
});

describe("flakes workflow", () => {
  test("only files issues on scheduled runs", () => {
    const workflowPath = join(import.meta.dir, "..", "..", ".github/workflows/flakes.yml");
    const workflow = Bun.YAML.parse(readFileSync(workflowPath, "utf8")) as {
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
