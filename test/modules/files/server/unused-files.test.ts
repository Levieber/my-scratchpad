// What a person is told of the files nothing uses, and deleting one without waiting for the clean-up.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { memoryBucket, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { Store } from "@/app/storage/store";
import { MEMBER_SCOPES, type Scope } from "@/modules/access/domain/scopes";
import { hashOpaqueToken } from "@/modules/access/server/auth";
import { DEFAULT_OWNER_ID } from "@/modules/access/storage/users";
import type { FileList } from "@/modules/files/domain/schemas";
import { cleanUpFiles } from "@/modules/files/server/clean-up";

const ADMIN = "admin-token-for-tests";
const DAY = 86_400_000;
let memory: ReturnType<typeof memoryBucket>;
let server: TestServer;
beforeEach(async () => {
  memory = memoryBucket();
  server = await testServer({ token: ADMIN, bucket: memory.bucket });
});
afterEach(() => server.stop());

const call = (method: string, path: string, body?: string | object, token = ADMIN) =>
  fetch(new URL(path, server.url), {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(typeof body === "object" && { "content-type": "application/json" }),
    },
    ...(body !== undefined && { body: typeof body === "object" ? JSON.stringify(body) : body }),
  });
const upload = (id: string, token = ADMIN) =>
  call("POST", `/api/files?id=${id}&name=${id}.txt`, `bytes of ${id}`, token);
const write = (id: string, body: string, title = id) =>
  call("POST", "/api/notes", { id, title, body });
const list = async (query = "", token = ADMIN) =>
  (await (await call("GET", `/api/files${query}`, undefined, token)).json()) as FileList;
const only = async (id: string) => (await list()).files.find((f) => f.id === id)!;
const remove = async (id: string, token = ADMIN) => {
  const res = await call("DELETE", `/api/files/${id}`, undefined, token);
  return [res.status, res.status === 204 ? undefined : (await res.json()).error];
};
const clean = () =>
  server.run(Effect.flatMap(Store, (s) => cleanUpFiles(s, memory.bucket, memory.bucket)));
const sql = (f: (sql: SqlClient.SqlClient) => Effect.Effect<unknown, unknown>) =>
  server.run(Effect.flatMap(SqlClient.SqlClient, f) as Effect.Effect<unknown, unknown>);
const tokenFor = (name: string, scopes: readonly Scope[], owner?: string) =>
  server.run(
    Effect.flatMap(Store, (s) =>
      Effect.gen(function* () {
        const owner_id = owner ?? (yield* s.createUser(name)).id;
        yield* s.createToken({
          owner_id,
          name,
          token_hash: hashOpaqueToken(name),
          scopes,
          author: null,
          caller: null,
          allowed_clients: [],
          expires_at: null,
          limit: null,
        });
        return name;
      }),
    ),
  );
const days = (iso: string | null) => Math.round((Date.parse(iso!) - Date.now()) / DAY);

describe("the list of files", () => {
  test("says which notes use each, and when one nothing uses is removed", async () => {
    await upload("file-0001");
    await upload("file-0002");
    await write("note-0001", "![a](/api/files/file-0001)", "Trip");
    expect(await only("file-0001")).toMatchObject({
      used_in: [{ id: "note-0001", title: "Trip", where: "note" }],
      remove_at: null,
    });
    const unused = await only("file-0002");
    expect([unused.used_in, days(unused.remove_at)]).toEqual([[], 30]);

    await clean();
    await sql(
      (q) => q`UPDATE files SET unused_at = ${new Date(Date.now() - 6 * DAY).toISOString()}
        WHERE id = 'file-0002'`,
    );
    expect(days((await only("file-0002")).remove_at)).toBe(24);
  });

  test("counts a note in the trash and an older version as uses, and says which it is", async () => {
    await upload("file-0001");
    await upload("file-0002");
    await write("note-0001", "/api/files/file-0001");
    await call("DELETE", "/api/notes/note-0001");
    await write("note-0002", "/api/files/file-0002");
    // By another author: one's own quick edits make one version, and it has no mention.
    await server.run(
      Effect.flatMap(Store, (s) =>
        s.forUser(DEFAULT_OWNER_ID).update("note-0002", { body: "none" }, "claude"),
      ),
    );
    expect((await only("file-0001")).used_in).toMatchObject([{ id: "note-0001", where: "trash" }]);
    expect(await only("file-0002")).toMatchObject({
      used_in: [{ id: "note-0002", where: "history" }],
      remove_at: null,
    });
  });

  test("tells apart the removed ones still in the bucket, until their bytes go", async () => {
    await upload("file-0001");
    const removed_at = new Date(Date.now() - 10 * DAY).toISOString();
    await sql((q) => q`UPDATE files SET unused_at = ${removed_at}, removed_at = ${removed_at}`);
    const { files, removed, used_bytes } = await list();
    expect([files, used_bytes, removed.length]).toEqual([[], 0, 1]);
    expect(removed[0]).toMatchObject({ id: "file-0001", name: "file-0001.txt", removed_at });
    expect(days(removed[0]!.erase_at)).toBe(386);
    await write("note-0001", "nothing");
    expect((await list("?note=note-0001")).removed).toEqual([]);
  });

  test("keeps the notes' titles from a credential that can't read notes", async () => {
    await upload("file-0001");
    await write("note-0001", "/api/files/file-0001", "Secret plan");
    const reader = await tokenFor("reader", ["files:read:self"], DEFAULT_OWNER_ID);
    const seen = await list("", reader);
    expect(seen.files[0]!.used_in).toEqual([{ id: "note-0001", title: null, where: "note" }]);
  });
});

describe("deleting a file for good", () => {
  test("takes its bytes at once and gives its room back, whatever backup lists it", async () => {
    await upload("file-0001");
    await call("POST", "/api/backups");
    expect(await remove("file-0001")).toEqual([204, undefined]);
    expect([...memory.objects.keys()].filter((k) => k.startsWith("files/"))).toEqual([]);
    expect(await list()).toMatchObject({ files: [], removed: [], used_bytes: 0 });
    expect((await call("GET", "/api/files/file-0001")).status).toBe(404);
    expect(await remove("file-0001")).toEqual([404, "fileNotFound"]);
    // Its id is refused until the clean-up, which could otherwise take the bytes of a new file.
    expect((await upload("file-0001")).status).toBe(502);
    await clean();
    expect((await upload("file-0001")).status).toBe(201);
  });

  test("is refused while a note shows it, and not for the trash or an older version", async () => {
    await upload("file-0001");
    await write("note-0001", "![a](/api/files/file-0001)");
    expect(await remove("file-0001")).toEqual([409, "fileInUse"]);
    expect((await call("GET", "/api/files/file-0001")).status).toBe(200);
    await call("DELETE", "/api/notes/note-0001");
    expect(await remove("file-0001")).toEqual([204, undefined]);
  });

  test("reaches one that was removed and is kept only for the backups", async () => {
    await upload("file-0001");
    const at = new Date(Date.now() - DAY).toISOString();
    await sql((q) => q`UPDATE files SET unused_at = ${at}, removed_at = ${at}`);
    expect(await remove("file-0001")).toEqual([204, undefined]);
    expect(memory.objects.size).toBe(0);
  });

  test("holds when the bucket fails: nobody opens it, and the clean-up takes its bytes", async () => {
    await upload("file-0001");
    memory.state.down = true;
    expect(await remove("file-0001")).toEqual([204, undefined]);
    memory.state.down = false;
    expect(memory.objects.size).toBe(1);
    expect((await call("GET", "/api/files/file-0001")).status).toBe(404);
    await write("note-0001", "/api/files/file-0001");
    await clean();
    expect(memory.objects.size).toBe(0);
  });

  test("needs the scope that deletes for good, and never reaches another account's", async () => {
    await upload("file-0001");
    const other = await tokenFor("other", MEMBER_SCOPES);
    await upload("file-0001", other);
    const writer = await tokenFor("writer", ["files:write:self"], DEFAULT_OWNER_ID);
    expect(await remove("file-0001", writer)).toEqual([403, "forbidden"]);
    expect(await remove("file-0001", other)).toEqual([204, undefined]);
    expect(await remove("file-0001", other)).toEqual([404, "fileNotFound"]);
    expect((await call("GET", "/api/files/file-0001")).status).toBe(200);
    expect([...memory.objects.keys()]).toEqual(["files/owner/file-0001"]);
  });
});
