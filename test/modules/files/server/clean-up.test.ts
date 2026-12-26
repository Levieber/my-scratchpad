// The clean-up at its edges: the bucket failing half way, uploads that never ended, erased accounts
// and what a client is told meanwhile. What it may delete at all is clean-up-laws.test.ts.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { memoryBucket, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { Store } from "@/app/storage/store";
import { hashOpaqueToken } from "@/modules/access/server/auth";
import { cleanUpFiles, deleteErasedFiles } from "@/modules/files/server/clean-up";

const ADMIN = "admin-token-for-tests";
let memory: ReturnType<typeof memoryBucket>;
let server: TestServer;
beforeEach(async () => {
  memory = memoryBucket();
  server = await testServer({
    token: ADMIN,
    bucket: memory.bucket,
    fileLimits: { maxBytes: 100, quotaBytes: 100 },
  });
});
afterEach(() => server.stop());

const call = (method: string, path: string, body?: string, token = ADMIN) =>
  fetch(new URL(path, server.url), {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body !== undefined && { body }),
  });
const upload = async (id: string, body = `bytes of ${id}`, token = ADMIN) => {
  const res = await call("POST", `/api/files?id=${id}&name=a.txt`, body, token);
  return [res.status, (await res.json()).error];
};
const used = async () => (await (await call("GET", "/api/files")).json()).used_bytes;
const opens = async (id: string, token = ADMIN) =>
  (await call("GET", `/api/files/${id}`, undefined, token)).status;
const clean = () =>
  server.run(Effect.flatMap(Store, (s) => cleanUpFiles(s, memory.bucket, memory.bucket)));
const sql = <A>(f: (sql: SqlClient.SqlClient) => Effect.Effect<A, unknown>) =>
  server.run(Effect.flatMap(SqlClient.SqlClient, f) as Effect.Effect<A, unknown>);
const rows = () => sql((q) => q<{ id: string }>`SELECT id FROM files ORDER BY id`);
/** As if it had been hidden for years. */
const longHidden = (id: string) =>
  sql(
    (q) => q`UPDATE files SET unused_at = '2020-01-01T00:00:00.000Z',
      removed_at = '2020-02-01T00:00:00.000Z' WHERE id = ${id}`,
  );
const keys = () => [...memory.objects.keys()].toSorted();

describe("a hidden file", () => {
  test("doesn't open or take room, and sending it again brings it back", async () => {
    await upload("file-0001", "x".repeat(60));
    await longHidden("file-0001");
    expect([await opens("file-0001"), await used()]).toEqual([404, 0]);
    expect(await upload("file-0002", "y".repeat(60))).toEqual([201, undefined]);
    expect(await upload("file-0001", "x".repeat(60))).toEqual([409, "fileQuotaReached"]);
    expect(await upload("file-0001", "other")).toEqual([409, "fileExists"]);
    await sql((q) => q`DELETE FROM files WHERE id = 'file-0002'`);
    expect(await upload("file-0001", "x".repeat(60))).toEqual([200, undefined]);
    expect(await opens("file-0001")).toBe(200);
  });
});

describe("deleting the bytes", () => {
  test("a bucket that fails leaves the file for the next run, its id refused until then", async () => {
    await upload("file-0001");
    await longHidden("file-0001");
    const { remove } = memory.bucket;
    memory.bucket.remove = () => Promise.reject(new Error("bucket down"));
    expect(await clean()).toEqual([false, true, true]);
    expect(await rows()).toEqual([{ id: "file-0001" }]);
    expect(await upload("file-0001")).toEqual([502, "filesUnavailable"]);
    memory.bucket.remove = remove;
    expect(await clean()).toEqual([true, true, true]);
    expect([await rows(), keys()]).toEqual([[], []]);
    expect(await upload("file-0001")).toEqual([201, undefined]);
  });

  test("waits for the account's own backups from before the file was hidden, and for no other's", async () => {
    await upload("file-0001");
    await longHidden("file-0001");
    const backup = (user: string) => `backups/pad-${user}-2020-01-15T00-00-00-000Z.json.gz`;
    memory.objects.set(backup("owner"), new Uint8Array(1));
    await clean();
    expect(keys()).toContain("files/owner/file-0001");
    memory.objects.delete(backup("owner"));
    memory.objects.set(backup("other"), new Uint8Array(1));
    await clean();
    expect(keys()).toEqual([backup("other")]);
  });

  test("forgets only a file whose bytes are going", async () => {
    await upload("file-0001");
    const forget = () =>
      server.run(Effect.flatMap(Store, (s) => s.forUser("owner").forgetFile("file-0001")));
    await forget();
    await longHidden("file-0001");
    await forget();
    expect(await rows()).toEqual([{ id: "file-0001" }]);
  });

  test("a bucket that can't be listed changes nothing: no backup seen isn't no backup", async () => {
    await upload("file-0001");
    await longHidden("file-0001");
    memory.state.down = true;
    await expect(clean()).rejects.toThrow();
    memory.state.down = false;
    expect(await rows()).toEqual([{ id: "file-0001" }]);
    expect(keys()).toEqual(["files/owner/file-0001"]);
  });
});

describe("a stray, which the database doesn't know", () => {
  const KEY = "files/owner/file-lost";
  const backupKey = (user: string) => `backups/pad-${user}-2026-01-15T00-00-00-000Z.json.gz`;
  const backup = (user: string, files: { id: string }[]) =>
    memory.objects.set(
      backupKey(user),
      new Uint8Array(Bun.gzipSync(JSON.stringify({ files, notes: [] }))),
    );
  const seen = (days: number) =>
    sql(
      (q) =>
        q`UPDATE stray_files SET seen_at = ${new Date(Date.now() - days * 86_400_000).toISOString()}`,
    );
  const strays = () => sql((q) => q`SELECT user_id, id FROM stray_files`);
  beforeEach(async () => {
    memory.objects.set(KEY, new Uint8Array(1));
    await clean();
  });

  test("goes after 30 days from when it was first seen, whoever's it was", async () => {
    memory.objects.set("files/nobody/file-lost", new Uint8Array(1));
    await clean();
    await seen(29);
    await clean();
    expect(keys()).toEqual(["files/nobody/file-lost", KEY]);
    await seen(30);
    expect(await clean()).toEqual([true, true, true, true, true]);
    expect([keys(), await strays()]).toEqual([[], []]);
  });

  test("stays while a backup of its own account lists it, and when one can't be read", async () => {
    await seen(400);
    backup("owner", [{ id: "file-lost" }]);
    await clean();
    expect(keys()).toContain(KEY);
    memory.objects.set(backupKey("owner"), new Uint8Array(3));
    expect(await clean()).toContain(false);
    expect(keys()).toContain(KEY);
    backup("owner", [{ id: "file-other" }]);
    backup("other", [{ id: "file-lost" }]);
    await clean();
    expect(keys()).not.toContain(KEY);
  });

  test("is a file again once it is sent or imported, and its wait starts over if it is lost again", async () => {
    await seen(29);
    expect(await upload("file-lost")).toEqual([201, undefined]);
    await clean();
    expect(await strays()).toEqual([]);
    await sql((q) => q`DELETE FROM files`);
    await clean();
    await clean();
    expect(keys()).toEqual([KEY]);
  });

  test("being deleted, refuses its id until its bytes are gone", async () => {
    await seen(30);
    const { remove } = memory.bucket;
    memory.bucket.remove = () => Promise.reject(new Error("bucket down"));
    expect(await clean()).toEqual([true, true, true, false]);
    expect(await upload("file-lost")).toEqual([502, "filesUnavailable"]);
    memory.bucket.remove = remove;
    await clean();
    expect(await upload("file-lost")).toEqual([201, undefined]);
  });

  test("a file sent while the strays are being looked through is not one", async () => {
    await seen(30);
    const { list } = memory.bucket;
    memory.bucket.list = async (prefix) => {
      const found = await list(prefix);
      if (prefix === "files/") await upload("file-lost");
      return found;
    };
    await clean();
    expect(await opens("file-lost")).toBe(200);
  });

  test("sent again while the backups are read, is kept", async () => {
    await seen(30);
    backup("owner", []);
    const { read } = memory.bucket;
    memory.bucket.read = async (key) => {
      if (key.startsWith("backups/")) await upload("file-lost");
      return read(key);
    };
    await clean();
    expect(await opens("file-lost")).toBe(200);
  });

  test("anything else in the bucket is left alone", async () => {
    const other = ["files/notes.txt", "files/owner/a/b", "images/a.png"];
    for (const key of other) memory.objects.set(key, new Uint8Array(1));
    await clean();
    await seen(400);
    await clean();
    expect(keys()).toEqual(other);
  });
});

test("an upload that never ended gives its room back after a day, unless it is sent again", async () => {
  await upload("file-0001");
  await upload("file-0002");
  const since = (when: string) =>
    sql((q) => q`UPDATE files SET stored_at = NULL, unused_at = ${when}`);
  await since(new Date(Date.now() - 23 * 3_600_000).toISOString());
  await clean();
  expect(await rows()).toHaveLength(2);
  await since(new Date(Date.now() - 25 * 3_600_000).toISOString());
  expect(await upload("file-0002")).toEqual([201, undefined]);
  await clean();
  expect([await rows(), keys()]).toEqual([[{ id: "file-0002" }], ["files/owner/file-0002"]]);
});

describe("an account removed", () => {
  const member = (name: string) =>
    server.run(
      Effect.flatMap(Store, (s) =>
        Effect.gen(function* () {
          const { id } = yield* s.createUser(name);
          yield* s.createToken({
            owner_id: id,
            name,
            token_hash: hashOpaqueToken(name),
            scopes: ["files:read:self", "files:write:self"],
            author: null,
            caller: null,
            allowed_clients: [],
            expires_at: null,
            limit: null,
          });
          yield* Effect.promise(() => upload("file-0001", "theirs", name));
          return id;
        }),
      ),
    );

  test("keeps its files while it can be restored, and loses them all once erased", async () => {
    const [kept, gone] = [await member("kept"), await member("gone")];
    await upload("file-0001");
    expect((await call("DELETE", `/api/users/${kept}`)).status).toBe(204);
    expect((await call("DELETE", `/api/users/${gone}?purge=true`)).status).toBe(204);
    const left = [`files/${kept}/file-0001`, "files/owner/file-0001"].toSorted();
    expect(keys()).toEqual(left);
    await clean();
    expect(keys()).toEqual(left);

    await server.run(Effect.flatMap(Store, (s) => s.purgeExpiredUsers("2999-01-01T00:00:00.000Z")));
    await clean();
    expect(keys()).toEqual(["files/owner/file-0001"]);
  });

  test("once erased, is looked at again for an upload that was under way, and while the bucket is down", async () => {
    const id = await member("gone");
    memory.state.down = true;
    expect((await call("DELETE", `/api/users/${id}?purge=true`)).status).toBe(204);
    memory.state.down = false;
    expect(await clean()).toEqual([true, true, true]);
    memory.objects.set(`files/${id}/file-late`, new Uint8Array(1));
    await sql((q) => q`UPDATE file_deletions SET requested_at = '2020-01-01T00:00:00.000Z'`);
    await clean();
    expect(keys()).toEqual([]);
    expect(await sql((q) => q`SELECT * FROM file_deletions`)).toEqual([]);
  });

  test("restored, gives its unused files the days they had left", async () => {
    const id = await member("away");
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    await sql((q) => q`UPDATE files SET unused_at = ${ago(45)} WHERE owner_id = ${id}`);
    await call("DELETE", `/api/users/${id}`);
    await sql((q) => q`UPDATE users SET deleted_at = ${ago(20)} WHERE id = ${id}`);
    expect((await call("POST", `/api/users/${id}/restore`)).status).toBeLessThan(300);
    await clean();
    const [file] = await sql((q) => q`SELECT removed_at FROM files WHERE owner_id = ${id}`);
    expect(file).toEqual({ removed_at: null });
  });

  test("an account there is never loses its files to the queue", async () => {
    await upload("file-0001");
    await sql((q) => q`INSERT INTO file_deletions VALUES ('owner', '2020-01-01T00:00:00.000Z')`);
    await server.run(Effect.flatMap(Store, (s) => deleteErasedFiles(s, memory.bucket)));
    expect(keys()).toEqual(["files/owner/file-0001"]);
  });
});
