// Real servers on one S3 bucket, which only a whole process joins: its settings, its database's
// folder and Bun's S3 client.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { pickFreePort } from "@scripts/free-port";
import { ROOT, spawnEnv } from "@test/support";

const dir = mkdtempSync(join(tmpdir(), "pad-bucket-"));
const objects = new Map<string, string>();
/** As much of S3 as the server asks for, with the bucket's name in the path. */
const s3 = Bun.serve({
  port: 0,
  fetch: async (req) => {
    const url = new URL(req.url);
    const key = decodeURIComponent(url.pathname).replace(/^\/notes\/?/, "");
    if (req.method === "PUT") {
      objects.set(key, await req.text());
      return new Response();
    }
    if (req.method === "DELETE") {
      objects.delete(key);
      return new Response(null, { status: 204 });
    }
    if (!key) {
      const prefix = url.searchParams.get("prefix") ?? "";
      const found = [...objects].filter(([k]) => k.startsWith(prefix));
      const contents = found.map(
        ([k, v]) => `<Contents><Key>${k}</Key><Size>${v.length}</Size></Contents>`,
      );
      return new Response(
        `<?xml version="1.0"?><ListBucketResult><Name>notes</Name><IsTruncated>false</IsTruncated>${contents.join("")}</ListBucketResult>`,
        { headers: { "content-type": "application/xml" } },
      );
    }
    const found = objects.get(key);
    return found === undefined ? new Response(null, { status: 404 }) : new Response(found);
  },
});
afterAll(async () => {
  await s3.stop(true);
  rmSync(dir, { recursive: true, force: true });
});

/** Runs a server until it listens or gives up, then stops it. */
const run = async (name: string, more: Record<string, string> = {}) => {
  const proc = Bun.spawn(["bun", "src/server.ts"], {
    cwd: ROOT,
    env: spawnEnv({
      PAD_PORT: String(await pickFreePort()),
      PAD_DB: join(dir, name, "pad.db"),
      PAD_BACKUP_BUCKET: "notes",
      PAD_BACKUP_ENDPOINT: s3.url.origin,
      PAD_BACKUP_ACCESS_KEY_ID: "key",
      PAD_BACKUP_SECRET_ACCESS_KEY: "secret",
      PAD_BACKUP_URL_STYLE: "path",
      ...more,
    }),
    stdout: "pipe",
    stderr: "pipe",
  });
  let output = "";
  for await (const chunk of proc.stdout.pipeThrough(new TextDecoderStream())) {
    output += chunk;
    if (output.includes("scratchpad listening on")) proc.kill();
  }
  return { code: await proc.exited, output };
};

test("a second server on a bucket stops before it opens a database, until it says whom it replaces", async () => {
  expect((await run("first")).code).toBe(0);
  const first = objects.get("server-id") ?? "";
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
