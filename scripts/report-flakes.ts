#!/usr/bin/env bun
// Opens `bug`, `ready` issues, or comments on the open ones, for any tests that failed during the scheduled flake-check workflow.
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";

export type OpenBug = {
  number: number;
  title: string;
  body: string;
};

const FAILURE_LINE = /^(?:✗|\(fail\))\s+(.+?)(?:\s+\[[\d.]+m?s\])?$/;
// Where what one test printed starts: after another's result, or a file's or a group's heading.
// Not an `::error` annotation, which sits between a test's error and the line naming the test.
const BOUNDARY =
  /^(?:✓|✗|\((?:pass|fail|skip|todo)\)|(?:##\[|::)(?:end)?group|\S+\.test\.tsx?:$|\s+\^ )/;
// A parallel run names every failure again at its end, under this.
const SUMMARY = /^\d+ tests? failed:$/;

// An issue's body holds 65 536 characters, and the error is at the end of what a test printed.
const KEPT = 6_000;

export type Failure = { name: string; count: number; output: string };

/** Each test that failed, how many times, and what its first failing run printed. */
export function readFailures(log: string): Failure[] {
  const lines = Bun.stripANSI(log).split("\n");
  const failures = new Map<string, Failure>();
  let start = 0;
  let summary = false;
  for (const [i, raw] of lines.entries()) {
    if (SUMMARY.test(raw)) summary = true;
    else if (summary && raw.trim() && !FAILURE_LINE.test(raw.trim())) summary = false;
    if (summary) continue;
    const name = FAILURE_LINE.exec(raw.trim())?.[1]?.trim();
    if (name) {
      const seen = failures.get(name);
      // bun says a timeout under the line naming the test.
      const end = lines[i + 1]?.trimStart().startsWith("^ ") ? i + 2 : i + 1;
      if (seen) seen.count++;
      else {
        const output = lines.slice(start, end).join("\n").trim().slice(-KEPT);
        failures.set(name, { name, count: 1, output });
      }
    }
    if (BOUNDARY.test(raw)) start = i + 1;
  }
  return [...failures.values()];
}

/**
 * The failures of each log, a file's name to what it holds. One from another browser than Chrome
 * says so in its name: a test can fail in one browser alone, which is an issue of its own.
 */
export const failuresIn = (logs: ReadonlyMap<string, string>): Failure[] =>
  [...logs].flatMap(([file, log]) => {
    const browser = /\be2e-(firefox|webkit)\.log$/.exec(file)?.[1];
    return readFailures(log).map((f) => (browser ? { ...f, name: `${f.name} [${browser}]` } : f));
  });

/** Extracts deduplicated failed test names from `bun test` output. */
export const parseFailures = (log: string) => readFailures(log).map((f) => f.name);

/** Picks whether to comment on an existing open `bug` issue or file a new one. */
export function planIssueAction(
  testName: string,
  openBugs: readonly OpenBug[],
): { kind: "comment"; issueNumber: number } | { kind: "create" } {
  // The same test in another browser is another issue.
  const names = (text: string) => text.replaceAll(`${testName} [`, "").includes(testName);
  const existing = openBugs.find((issue) => names(issue.title) || names(issue.body));
  return existing ? { kind: "comment", issueNumber: existing.number } : { kind: "create" };
}

type Run = { url: string; runs: string; commit: string };

// A fence of tildes, which the backticks in a test's output can't close, and which keeps a name
// written with an @ from notifying anyone.
const fenced = (output: string) => `~~~~text\n${output.replaceAll("~~~~", "~ ~ ~ ~")}\n~~~~`;

const failed = ({ count }: Failure, { runs, url, commit }: Run) =>
  `${count} of ${runs} runs failed at ${commit}: ${url}`;

/** In the form an issue is taken from (.agents/skills/create-issue), since it is filed `ready`. */
export function formatBody(failure: Failure, run: Run): string {
  return [
    "## Objective",
    "",
    "The test passes every time, so a red check means something is broken.",
    "",
    "## Context",
    "",
    `- **Test:** \`${failure.name}\``,
    `- **Flake check:** ${failed(failure, run)}`,
    "- **Files** (screenshot, accessibility tree, trace): the `flake-artifacts-*` artifacts of that run, for a browser test.",
    "",
    "What the first failing run printed:",
    "",
    fenced(failure.output),
    "",
    "## Done when",
    "",
    "- [ ] The cause is reproduced by a test that fails every time, and is fixed.",
    "",
    "## Decisions",
    "",
    "- No retry and no longer timeout (`.agents/skills/ship-change/SKILL.md`).",
  ].join("\n");
}

export function formatComment(failure: Failure, run: Run): string {
  return [
    `Failed again: \`${failure.name}\`, ${failed(failure, run)}`,
    fenced(failure.output),
  ].join("\n\n");
}

export function createArgs(failure: Failure, run: Run): string[] {
  const title = `Flaky test: ${failure.name}`.slice(0, 200);
  const labels = ["--label", "bug", "--label", "ready"];
  return ["issue", "create", ...labels, "--title", title, "--body", formatBody(failure, run)];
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
      commit: { type: "string", default: "(unknown commit)" },
    },
  });
  const logs = new Map(
    positionals
      .filter((file) => existsSync(file))
      .map((file) => [file, readFileSync(file, "utf8")] as const),
  );
  const found = failuresIn(logs);
  // A job can fail with no test named: a crash, or the setup. The end of its log says which.
  const failures = found.length
    ? found
    : [
        {
          name: "Flake check workflow failure",
          count: 1,
          output: [...logs.values()].join("\n").trim().slice(-KEPT),
        },
      ];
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
  const run = {
    url: values["run-url"] || "(unknown run URL)",
    runs: values.runs || "5",
    commit: values.commit,
  };

  for (const failure of failures) {
    const action = planIssueAction(failure.name, openBugs);
    if (action.kind === "comment") {
      gh(["issue", "comment", String(action.issueNumber), "--body", formatComment(failure, run)]);
      console.log(`Updated bug #${action.issueNumber} for ${failure.name}`);
    } else console.log(`Opened ${gh(createArgs(failure, run))} for ${failure.name}`);
  }
}
