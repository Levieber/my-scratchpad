import { afterEach, describe, expect, test } from "bun:test";

import { answersFor, type TestServer, testServer } from "@test/support";

const servers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

async function boot() {
  const server = await testServer();
  servers.push(server);
  return server;
}

describe("test servers name themselves", () => {
  test("an answer carries the stamp of the server that gave it", async () => {
    const [a, b] = [await boot(), await boot()];
    const stamps = await Promise.all(
      [a, b].map(async (s) =>
        (await fetch(new URL("/api/health", s.url))).headers.get("x-test-server"),
      ),
    );
    expect(stamps).toEqual([a.id, b.id]);
    expect(a.id).not.toBe(b.id);
  });

  test("an answer from another server than the one at an address fails, naming both and the ledger", async () => {
    const [a, b] = [await boot(), await boot()];
    // A stray answer is what this expects to see: a's address, answered with b's stamp.
    answersFor(a.url.origin, b);
    const error = await fetch(new URL("/api/health", a.url)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toContain(`was answered by ${a.id}, not by ${b.id}`);
    // Beside whoever held that port earlier in the run.
    const held = message.split("\n").find((line) => line.startsWith(`held ${a.url.origin}: `));
    expect(held).toContain(`${a.id} (`);
    expect(message).toContain(`answering server: ${a.id}`);
  });
});
