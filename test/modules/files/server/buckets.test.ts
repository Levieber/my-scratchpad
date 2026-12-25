// Backups and files each in a bucket of their own: every byte goes to, and leaves, the right one.
import { afterEach, expect, test } from "bun:test";

import { memoryBucket, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { Store } from "@/app/storage/store";
import { runBackup } from "@/modules/data/server/backups";
import { cleanUpFiles } from "@/modules/files/server/clean-up";

const TOKEN = "admin-token-for-tests";
const servers: TestServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

type Memory = ReturnType<typeof memoryBucket>;

const boot = async (backups?: Memory) => {
  const files = memoryBucket();
  const server = await testServer({
    token: TOKEN,
    buckets: { backups: backups?.bucket, files: files.bucket },
  });
  servers.push(server);
  const call = (method: string, path: string, body?: string) =>
    fetch(new URL(path, server.url), {
      method,
      headers: {
        authorization: `Bearer ${TOKEN}`,
        ...(path === "/api/import" && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body }),
    });
  const clean = () =>
    server.run(Effect.flatMap(Store, (s) => cleanUpFiles(s, files.bucket, backups?.bucket)));
  /** The database loses its files, and more time goes by than a stray is given. */
  const loseFiles = async () => {
    const sql = (f: (sql: SqlClient.SqlClient) => Effect.Effect<unknown, unknown>) =>
      server.run(Effect.flatMap(SqlClient.SqlClient, f) as Effect.Effect<unknown>);
    await sql((q) => q`DELETE FROM files`);
    await clean();
    await sql((q) => q`UPDATE stray_files SET seen_at = '2020-01-01T00:00:00.000Z'`);
  };
  const upload = async () =>
    expect((await call("POST", "/api/files?id=file-0001&name=a.txt", "bytes")).status).toBe(201);
  return { server, files, call, clean, loseFiles, upload };
};
const keys = (memory: Memory) => [...memory.objects.keys()];

test("a file lost with the database waits in its bucket for the backup in the other", async () => {
  const backups = memoryBucket();
  const { server, files, call, clean, loseFiles, upload } = await boot(backups);
  await upload();
  await server.run(Effect.flatMap(Store, (s) => runBackup(s, backups.bucket)));
  const archive = await (await call("GET", "/api/export")).text();
  expect(keys(files)).toEqual(["files/owner/file-0001"]);
  expect(keys(backups)).toEqual([expect.stringMatching(/^backups\/pad-owner-/)]);

  await loseFiles();
  expect(await clean()).toEqual([true, true, true, true]);
  const imported = await (await call("POST", "/api/import", archive)).json();
  expect(imported).toMatchObject({ files: { created: 1 }, failed: [] });

  await loseFiles();
  backups.objects.clear();
  await clean();
  expect(keys(files)).toEqual([]);
});

test("erasing an account empties both", async () => {
  const backups = memoryBucket();
  const { server, files, call } = await boot(backups);
  const { id } = await server.run(Effect.flatMap(Store, (s) => s.createUser("gone")));
  files.objects.set(`files/${id}/file-0001`, new Uint8Array(1));
  backups.objects.set(`backups/pad-${id}-2026-01-15T00-00-00-000Z.json.gz`, new Uint8Array(1));
  expect((await call("DELETE", `/api/users/${id}?purge=true`)).status).toBe(204);
  expect([keys(files), keys(backups)]).toEqual([[], []]);
});

test("files work with backups off", async () => {
  const { call, clean, upload } = await boot();
  await upload();
  expect(await (await call("GET", "/api/backups")).json()).toMatchObject({ enabled: false });
  expect(await clean()).toEqual([true, true, true]);
  expect((await call("GET", "/api/files/file-0001")).status).toBe(200);
});
