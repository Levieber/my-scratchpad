#!/usr/bin/env bun
// What the server's log says of a period: which routes are slow or refuse, for which clients,
// commands and tools, and which jobs failed.
//
//   railway logs --json --since 1d | bun run logs:summary [--slow=<ms>]
//   bun run logs:summary [--slow=<ms>] saved.jsonl...
//
// It reads the lines the server writes in production (docs/deployment.md#logs--builds), as they are
// or as Railway hands them back, and prints counts and names only. A request is slow from 500 ms.
import { parseArgs } from "node:util";

type Fields = Record<string, unknown>;
type Line = { message: string; level: string; at: string; fields: Fields };

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown, otherwise = "") => (typeof value === "string" ? value : otherwise);

/** One line of the log, or null for text that isn't one. Railway writes the levels in lower case. */
const read = (written: string): Line | null => {
  try {
    const line: unknown = JSON.parse(written);
    if (!isFields(line)) return null;
    // An error is logged as its name and then what caused it.
    const [message] = [line["message"]].flat();
    return {
      message: text(message),
      level: text(line["level"]).toLowerCase(),
      at: text(line["timestamp"]),
      fields: isFields(line["annotations"]) ? line["annotations"] : {},
    };
  } catch {
    return null;
  }
};

const ms = ({ fields }: Line, name = "durationMs") => Number(fields[name] ?? 0);

const status = ({ fields }: Line) => Number(fields["status"]);

const field =
  (name: string) =>
  ({ fields }: Line) =>
    text(fields[name], "unknown");

const failures = (lines: readonly Line[]) => lines.filter(({ fields }) => fields["ok"] !== true);

/** The value 95 in 100 are at or under. */
const p95 = (values: readonly number[]) =>
  values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1] ?? 0;

const table = (title: string, header: readonly string[], rows: readonly (readonly unknown[])[]) => {
  if (!rows.length) return [];
  const cells = [header, ...rows].map((row) => row.map(String));
  const widths = header.map((_, i) => Math.max(...cells.map((row) => row[i]!.length)));
  // Names to the left, numbers to the right.
  const shown = cells.map((row) =>
    row
      .map((cell, i) => (i === 0 ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!)))
      .join("  ")
      .trimEnd(),
  );
  return ["", title, ...shown.map((row) => `  ${row}`)];
};

const grouped = (lines: readonly Line[], nameOf: (line: Line) => string) =>
  [...Map.groupBy(lines, nameOf)].toSorted(
    ([a, x], [b, y]) => y.length - x.length || a.localeCompare(b),
  );

/** The report on what `log` holds, a request being slow from `slow` milliseconds. */
export const summarize = (log: string, slow: number) => {
  const all = log.split("\n").filter((line) => line.trim() !== "");
  const lines = all.map(read).filter((line) => line !== null);
  const named = (message: string) => lines.filter((line) => line.message === message);
  const requests = named("request");
  const calls = named("tool");
  const jobs = named("job");

  const requestTable = (title: string, of: readonly Line[], nameOf: (line: Line) => string) =>
    table(
      title,
      ["", "requests", "refused", "errors", "slow", "p95 ms", "p95 db ms"],
      grouped(of, nameOf).map(([name, group]) => [
        name,
        group.length,
        group.filter((line) => status(line) >= 400 && status(line) < 500).length,
        group.filter((line) => status(line) >= 500).length,
        group.filter((line) => ms(line) >= slow).length,
        p95(group.map((line) => ms(line))),
        p95(group.map((line) => ms(line, "dbMs"))),
      ]),
    );

  // A remote tool call is a line of its own, and the requests it made share its id: they are left
  // out where commands and tools are counted, so the call isn't counted again.
  const called = new Set(calls.map((line) => line.fields["requestId"]));
  const byOperation = requests.filter(
    ({ fields }) => fields["operation"] !== undefined && !called.has(fields["requestId"]),
  );
  const times = lines
    .map((line) => line.at)
    .filter(Boolean)
    .toSorted();
  const reads = (route: string) => requests.filter((line) => line.fields["route"] === route).length;

  return [
    lines.length
      ? `${lines.length} lines, ${times[0] ?? "?"} to ${times.at(-1) ?? "?"}`
      : "No log lines",
    ...(all.length > lines.length ? [`${all.length - lines.length} lines of plain text`] : []),
    `Read by agents: /llms.txt ${reads("/llms.txt")}, component schemas ${reads("/api/components")}`,
    ...requestTable(
      `Routes (slow: ${slow} ms or more)`,
      requests,
      (line) => `${field("method")(line)} ${field("route")(line)}`,
    ),
    ...requestTable("Clients", requests, field("client")),
    ...requestTable(
      "Commands and local tools (a tool call can be several requests)",
      byOperation,
      (line) => `${field("client")(line)}: ${field("operation")(line)}`,
    ),
    ...table(
      "Remote tools",
      ["", "calls", "failed", "slow", "p95 ms"],
      grouped(calls, field("tool")).map(([name, group]) => [
        name,
        group.length,
        failures(group).length,
        group.filter((line) => ms(line) >= slow).length,
        p95(group.map((line) => ms(line))),
      ]),
    ),
    ...table(
      "Why requests and tools failed",
      ["", "times"],
      grouped(
        [...requests.filter((line) => status(line) >= 400), ...failures(calls)],
        ({ message, fields }) =>
          [message === "tool" ? fields["tool"] : fields["route"], fields["code"], fields["rule"]]
            .map((part) => text(part))
            .filter(Boolean)
            .join(" "),
      ).map(([name, group]) => [name, group.length]),
    ),
    ...table(
      "Jobs",
      ["", "runs", "failed", "p95 ms"],
      grouped(jobs, field("job")).map(([name, group]) => [
        name,
        group.length,
        failures(group).length,
        p95(group.map((line) => ms(line))),
      ]),
    ),
    ...table(
      "Other errors",
      ["", "times"],
      grouped(
        lines.filter(
          ({ level, message }) => level === "error" && message !== "request" && message !== "job",
        ),
        (line) => line.message.split("\n", 1)[0]!.slice(0, 100),
      ).map(([name, group]) => [name, group.length]),
    ),
  ].join("\n");
};

const usage = () => {
  console.error("Usage: bun run logs:summary [--slow=<ms>] [<saved log>...]  (or on stdin)");
  process.exit(2);
};

if (import.meta.main) {
  const { values, positionals } = (() => {
    try {
      return parseArgs({ allowPositionals: true, options: { slow: { type: "string" } } });
    } catch {
      return usage();
    }
  })();
  const slow = Number(values.slow ?? 500);
  if (!(slow > 0) || (!positionals.length && process.stdin.isTTY)) usage();
  const texts = positionals.length
    ? await Promise.all(positionals.map((path) => Bun.file(path).text()))
    : [await Bun.stdin.text()];
  console.log(summarize(texts.join("\n"), slow));
}
