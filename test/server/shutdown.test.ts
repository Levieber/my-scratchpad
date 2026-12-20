import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ROOT, spawnEnv } from "@test/support";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";

import { teardown } from "@/server/serve";

const dir = mkdtempSync(join(tmpdir(), "pad-shutdown-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const exitCodeOf = (exit: Exit.Exit<unknown, unknown>) => {
  const codes: number[] = [];
  const quiet = [spyOn(console, "log"), spyOn(console, "error")].map((spy) =>
    spy.mockImplementation(() => {}),
  );
  try {
    teardown(exit, (code) => void codes.push(code));
  } finally {
    for (const spy of quiet) spy.mockRestore();
  }
  return codes;
};

const pickFreePort = async () => {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const port = probe.port;
  await probe.stop(true);
  return port;
};

/** Wait until this child process logs its own bound address, so we never probe another test's port. */
async function startServer(signal: "SIGTERM" | "SIGINT") {
  for (let attempt = 0; attempt < 5; attempt++) {
    const port = await pickFreePort();
    const setupToken = crypto.randomUUID();
    const proc = Bun.spawn(["bun", "src/server.ts"], {
      cwd: ROOT,
      env: spawnEnv({
        NODE_ENV: "production",
        PAD_PORT: String(port),
        PAD_DB: join(dir, `${signal}.db`),
        PAD_SETUP_TOKEN: setupToken,
      }),
      stdout: "pipe",
      stderr: "pipe",
    });

    let output = "";
    let markReady: (() => void) | undefined;
    let isReady = false;
    const ready = new Promise<void>((resolve) => {
      markReady = resolve;
    });
    const drain = (stream: ReadableStream<Uint8Array>) =>
      (async () => {
        const reader = stream.getReader();
        const decoder = new TextDecoder();
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            output += decoder.decode(value, { stream: true });
            if (!isReady && output.includes("scratchpad listening on")) {
              isReady = true;
              markReady?.();
            }
          }
        } catch {
          // Process exited or stream closed.
        }
      })();
    const outDone = drain(proc.stdout);
    const errDone = drain(proc.stderr);

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timer = new Promise<void>((resolve) => {
      timeoutId = setTimeout(resolve, 10_000);
    });
    await Promise.race([ready, proc.exited, timer]);
    clearTimeout(timeoutId);
    if (isReady) return { proc, port, setupToken };

    if (proc.exitCode === null) proc.kill("SIGKILL");
    await Promise.all([proc.exited, outDone, errDone]);
    if (output.includes("EADDRINUSE") || output.includes("address already in use")) continue;
    throw new Error(
      `the server exited before listening (code ${proc.exitCode}): ${output.slice(0, 500)}`,
    );
  }
  throw new Error("could not bind a free port after 5 attempts");
}

describe("exit code", () => {
  test("a signal's interrupt is a requested shutdown, not a crash", () => {
    expect(exitCodeOf(Exit.failCause(Cause.interrupt(1)))).toEqual([0]);
  });

  test("a failure of the server still exits non-zero", () => {
    expect(exitCodeOf(Exit.fail("boom"))).toEqual([1]);
    expect(exitCodeOf(Exit.die(new Error("boom")))).toEqual([1]);
    // An interrupt next to a real failure is still a failure.
    expect(
      exitCodeOf(Exit.failCause(Cause.combine(Cause.interrupt(1), Cause.fail("boom")))),
    ).toEqual([1]);
  });

  // What a redeploy does to the running service: Railway sends SIGTERM, and an on-failure restart
  // policy (Railway's, systemd's) reads a non-zero exit as a crash.
  test.each(["SIGTERM", "SIGINT"] as const)(
    "the real server exits 0 on %s",
    async (signal) => {
      const { proc, port, setupToken } = await startServer(signal);
      const base = `http://127.0.0.1:${port}`;
      const status = (headers: Record<string, string>) =>
        fetch(`${base}/api/notes?limit=1`, { headers }).then(
          (r) => r.status,
          () => 0,
        );
      expect(await status({})).toBe(401);
      const setup = await fetch(`${base}/api/auth/setup`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          setup_token: setupToken,
          username: "owner",
          password: "correct-horse-battery",
        }),
      });
      const cookie = setup.headers.getSetCookie()[0]!.split(";")[0]!;
      expect(await status({ cookie })).toBe(200);
      proc.kill(signal);
      expect(await proc.exited).toBe(0);
    },
    15_000,
  );
});
