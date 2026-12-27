// Real servers on one S3 bucket, which only a whole process joins: its settings, its database's
// folder and Bun's S3 client.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { pickFreePort } from "@scripts/free-port";
import { localBucket } from "@scripts/local-bucket";
import { ROOT, spawnEnv } from "@test/support";

const dir = mkdtempSync(join(tmpdir(), "pad-bucket-"));
const { objects, settings, stop } = localBucket();
afterAll(async () => {
  await stop();
  rmSync(dir, { recursive: true, force: true });
});

/** Runs a server until it listens or gives up, then stops it. */
const run = async (name: string, more: Record<string, string> = {}) => {
  const proc = Bun.spawn(["bun", "src/server.ts"], {
    cwd: ROOT,
    env: spawnEnv({
      PAD_PORT: String(await pickFreePort()),
      PAD_DB: join(dir, name, "pad.db"),
      ...settings,
      ...more,
    }),
    stdout: "pipe",
    stderr: "pipe",
  });
  let output = "";
  let stopping = false;
  for await (const chunk of proc.stdout.pipeThrough(new TextDecoderStream())) {
    output += chunk;
    if (stopping || !output.includes("scratchpad listening on")) continue;
    // Once: a server that has stopped no longer handles the signal, and a second one ends it with 143.
    stopping = true;
    proc.kill();
  }
  return { code: await proc.exited, output };
};

test("a second server on a bucket stops before it opens a database, until it says whom it replaces", async () => {
  expect((await run("first")).code).toBe(0);
  const first = new TextDecoder().decode(objects.get("server-id"));
  expect(first).not.toBe("");

  const before = [...objects];
  const refused = await run("second");
  expect([refused.code, refused.output]).toEqual([
    1,
    expect.stringContaining(`PAD_REPLACES_SERVER=${first}`),
  ]);
  expect([...objects]).toEqual(before);
  expect(await Bun.file(join(dir, "second", "pad.db")).exists()).toBe(false);

  expect((await run("first")).code).toBe(0);
  expect((await run("second", { PAD_REPLACES_SERVER: first })).code).toBe(0);
  expect((await run("first")).code).toBe(1);
}, 60_000);
