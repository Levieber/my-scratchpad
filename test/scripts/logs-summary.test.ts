// `bun run logs:summary` on lines as the server writes them and as Railway hands them back.
import { describe, expect, test } from "bun:test";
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
        "Bun has crashed",
      ].join("\n"),
      500,
    );
    expect(row(report, "Jobs", "backup")).toEqual([2, 1, 90]);
    expect(row(report, "Other errors", "unhandled")).toEqual([1]);
    expect(row(report, "Other errors", "server failed")).toEqual([1]);
    expect(report).toContain("/llms.txt 1");
    expect(report).toContain("1 lines of plain text");
  });

  test("an empty log is said to be", () => {
    expect(summarize("", 500)).toStartWith("No log lines");
  });
});

test("the command reads stdin, and refuses a time that isn't one", async () => {
  const run = async (args: string[]) => {
    const proc = Bun.spawn([process.execPath, join(ROOT, "scripts/logs-summary.ts"), ...args], {
      stdin: new Blob([request({ durationMs: 60 })]),
      env: spawnEnv(),
      stdout: "pipe",
      stderr: "pipe",
    });
    return { out: await new Response(proc.stdout).text(), code: await proc.exited };
  };
  const [fine, wrong] = await Promise.all([run(["--slow=50"]), run(["--slow=fast"])]);
  expect([fine.code, row(fine.out, "Routes", "GET /api/notes")]).toEqual([0, [1, 0, 0, 1, 60, 1]]);
  expect(wrong.code).toBe(2);
});
