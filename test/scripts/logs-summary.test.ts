// `bun run logs:summary` on lines as the server writes them and as Railway hands them back.
import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { summarize } from "@scripts/logs-summary";
import { ROOT, spawnEnv } from "@test/support";

const line = (message: unknown, annotations: Record<string, unknown> = {}, level = "info") =>
  JSON.stringify({ message, level, timestamp: "2026-10-01T10:00:00.000Z", annotations });

const request = (fields: Record<string, unknown>) =>
  line("request", {
    requestId: crypto.randomUUID(),
    method: "GET",
    route: "/api/notes",
    status: 200,
    client: "pwa",
    durationMs: 10,
    dbMs: 1,
    ...fields,
  });

/** The numbers of the row named `name`, in the table called `title`. */
const row = (report: string, title: string, name: string) => {
  const table = report.split("\n\n").find((part) => part.startsWith(title));
  const found = table?.split("\n").find((text) => text.trimStart().startsWith(`${name}  `));
  return found?.trim().slice(name.length).trim().split(/\s+/).map(Number);
};

describe("summary", () => {
  test("counts refused, failed and slow requests by route and client", () => {
    const report = summarize(
      [
        request({}),
        request({ status: 404, code: "noteNotFound", route: "/api/notes/:id" }),
        request({ status: 500, code: "internal", durationMs: 900, dbMs: 800 }),
        request({ durationMs: 500, client: "raycast" }),
      ].join("\n"),
      500,
    );
    expect(row(report, "Routes", "GET /api/notes")).toEqual([3, 0, 1, 2, 900, 800]);
    expect(row(report, "Routes", "GET /api/notes/:id")).toEqual([1, 1, 0, 0, 10, 1]);
    expect(row(report, "Clients", "raycast")).toEqual([1, 0, 0, 1, 500, 1]);
    expect(row(report, "Why", "/api/notes/:id noteNotFound")).toEqual([1]);
  });

  test("a remote tool call counts once, though its requests name the tool too", () => {
    const remote = { client: "mcp", operation: "scratchpad_get" };
    const report = summarize(
      [
        request({ ...remote, requestId: "remote", status: 404, code: "noteNotFound" }),
        line("tool", {
          requestId: "remote",
          tool: "scratchpad_get",
          ok: false,
          code: "noteNotFound",
          durationMs: 20,
        }),
        request({ ...remote, requestId: "local" }),
      ].join("\n"),
      500,
    );
    expect(row(report, "Remote tools", "scratchpad_get")).toEqual([1, 1, 0, 20]);
    expect(row(report, "Commands", "mcp: scratchpad_get")).toEqual([1, 0, 0, 0, 10, 1]);
    expect(row(report, "Why", "scratchpad_get noteNotFound")).toEqual([1]);
  });

  test("shows failed jobs, other errors and what agents read, whatever the level's case", () => {
    const report = summarize(
      [
        line("job", { job: "backup", ok: true, durationMs: 40 }),
        line("job", { job: "backup", ok: false, durationMs: 90 }, "error"),
        line(["unhandled", { secret: "x" }], {}, "error"),
        line("server failed", {}, "ERROR"),
        request({ route: "/llms.txt" }),
        request({ route: "/api/components" }),
        request({ route: "/api/components/:name" }),
        "Bun has crashed",
      ].join("\n"),
      500,
    );
    expect(row(report, "Jobs", "backup")).toEqual([2, 1, 90]);
    expect(row(report, "Other errors", "unhandled")).toEqual([1]);
    expect(row(report, "Other errors", "server failed")).toEqual([1]);
    expect(report).toContain("/llms.txt 1, component schemas 2");
    expect(report).toContain("1 lines of plain text");
  });

  test("an empty log is said to be", () => {
    expect(summarize("", 500)).toStartWith("No log lines");
  });
});

describe("the command", () => {
  const dir = mkdtempSync(join(tmpdir(), "pad-logs-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  // A stand-in for `railway` with two pages of one line, the older behind the first's cursor.
  const page = (durationMs: number, older: string | null) =>
    JSON.stringify({
      rows: {
        columns: ["timestamp", "level", "message", "attributes"].map((name) => ({ name })),
        rows: [
          [
            "2026-10-01T10:00:00.000Z",
            "info",
            "request",
            {
              annotations: { method: "GET", route: "/api/notes", status: 200, durationMs, dbMs: 1 },
            },
          ],
        ],
        olderCursor: older,
        hasMore: { older: older !== null },
      },
    });
  writeFileSync(
    join(dir, "railway"),
    `#!/bin/sh
echo "$*" >> "${dir}/asked"
case "$*" in
  *--since=never*) echo '{"error":"no such range"}'; exit 1 ;;
  *--before=c1*) echo '${page(700, null)}' ;;
  *) echo '${page(60, "c1")}' ;;
esac
`,
  );
  chmodSync(join(dir, "railway"), 0o755);

  const run = async (args: string[], stdin = "") => {
    const proc = Bun.spawn([process.execPath, join(ROOT, "scripts/logs-summary.ts"), ...args], {
      stdin: new Blob([stdin]),
      env: { ...spawnEnv(), PATH: `${dir}:${process.env["PATH"]}` },
      stdout: "pipe",
      stderr: "pipe",
    });
    return { out: await new Response(proc.stdout).text(), code: await proc.exited };
  };

  test("reads a log on stdin, and refuses what it can't use", async () => {
    const { out } = await run(["--slow=50"], request({ durationMs: 60 }));
    expect(row(out, "Routes", "GET /api/notes")).toEqual([1, 0, 0, 1, 60, 1]);
    const wrong = [["--slow=fast"], ["--save=x"], ["--since=1d", "saved.jsonl"], ["--nope"]];
    const codes = await Promise.all(wrong.map(async (args) => (await run(args)).code));
    expect(codes).toEqual([2, 2, 2, 2]);
  });

  test("asks Railway for every page of a period, and saves what it can read again", async () => {
    const save = join(dir, "saved.jsonl");
    const live = await run(["--since=7d", "--until=1d", `--save=${save}`]);
    expect(row(live.out, "Routes", "GET /api/notes")).toEqual([2, 0, 0, 1, 700, 1]);
    const asked = readFileSync(join(dir, "asked"), "utf8").trim().split("\n");
    expect(asked).toHaveLength(2);
    for (const command of asked) expect(command).toContain("--since=7d --until=1d");
    expect((await run([save])).out).toBe(live.out);
  });

  test("fails when Railway does, rather than summing up part of a period", async () => {
    expect((await run(["--since=never"])).code).toBe(1);
  });
});
