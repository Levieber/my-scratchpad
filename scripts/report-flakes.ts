#!/usr/bin/env bun
// Opens or updates `bug` issues for any tests that failed during the scheduled flake-check workflow.
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";

export type OpenBug = {
  number: number;
  title: string;
  body: string;
};

const FAILURE_LINE = /^(?:✗|\(fail\))\s+(.+?)(?:\s+\[[\d.]+m?s\])?$/;

/** Extracts deduplicated failed test names from `bun test` output. */
export function parseFailures(log: string): string[] {
  const seen = new Set<string>();
  for (const raw of log.split("\n")) {
    const match = FAILURE_LINE.exec(raw.trim());
    if (match?.[1]) seen.add(match[1].trim());
  }
  return [...seen];
}

/** Picks whether to comment on an existing open `bug` issue or file a new one. */
export function planIssueAction(
  testName: string,
  openBugs: readonly OpenBug[],
): { kind: "comment"; issueNumber: number } | { kind: "create" } {
  const existing = openBugs.find(
    (issue) => issue.title.includes(testName) || issue.body.includes(testName),
  );
  return existing ? { kind: "comment", issueNumber: existing.number } : { kind: "create" };
}

export function formatBody(testName: string, runUrl: string, runs: string): string {
  return [
    `Flaky test detected during the scheduled flake check (\`${runs}\` runs per file).`,
    "",
    `- **Test:** \`${testName}\``,
    `- **Workflow run:** ${runUrl}`,
    "",
    "Fix the test at its cause rather than retrying it (`.agents/skills/implement-issue/SKILL.md`).",
  ].join("\n");
}

export function formatComment(testName: string, runUrl: string, runs: string): string {
  return `Failed again in flake check (\`${runs}\` runs) for \`${testName}\`: ${runUrl}`;
}

function gh(args: string[]): string {
  const res = Bun.spawnSync(["gh", ...args], { stdout: "pipe", stderr: "pipe" });
  if (res.exitCode !== 0)
    throw new Error(`gh ${args.join(" ")}: ${res.stderr.toString().trim() || res.exitCode}`);
  return res.stdout.toString().trim();
}

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      "run-url": { type: "string", default: "" },
      runs: { type: "string", default: "5" },
    },
  });
  const combined = positionals
    .filter((file) => existsSync(file))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
  const failures = parseFailures(combined);
  const names = failures.length > 0 ? failures : ["Flake check workflow failure"];
  const openBugs = JSON.parse(
    gh([
      "issue",
      "list",
      "--state",
      "open",
      "--label",
      "bug",
      "--limit",
      "100",
      "--json",
      "number,title,body",
    ]),
  ) as OpenBug[];
  const runUrl = values["run-url"] || "(unknown run URL)";
  const runs = values.runs || "5";

  for (const name of names) {
    const action = planIssueAction(name, openBugs);
    if (action.kind === "comment") {
      gh([
        "issue",
        "comment",
        String(action.issueNumber),
        "--body",
        formatComment(name, runUrl, runs),
      ]);
      console.log(`Updated bug #${action.issueNumber} for ${name}`);
    } else {
      const title = `Flaky test: ${name}`.slice(0, 200);
      const url = gh([
        "issue",
        "create",
        "--label",
        "bug",
        "--title",
        title,
        "--body",
        formatBody(name, runUrl, runs),
      ]);
      console.log(`Opened ${url} for ${name}`);
    }
  }
}
