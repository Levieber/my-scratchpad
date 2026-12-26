// The files of notes in an archive: what an export lists, and what an import can bring back.
import { afterEach, describe, expect, test } from "bun:test";

import { memoryBucket, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";

import { Store } from "@/app/storage/store";
import { MEMBER_SCOPES } from "@/modules/access/domain/scopes";
import { hashOpaqueToken } from "@/modules/access/server/auth";
import { DEFAULT_OWNER_ID, MEMBER_ROLE_ID } from "@/modules/access/storage/users";
import type { ExportArchive } from "@/modules/data/domain/archive";
import { takeBackup } from "@/modules/data/server/backups";

const ADMIN = "admin-token-for-tests";
const servers: TestServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

type Memory = ReturnType<typeof memoryBucket>;

async function boot(
  options: Parameters<typeof testServer>[0] = {},
  memory: Memory | null = memoryBucket(),
) {
  const server = await testServer({
    token: ADMIN,
    ...(memory && { bucket: memory.bucket }),
    ...options,
  });
  servers.push(server);
  const call = async (method: string, path: string, body?: BodyInit | object, token = ADMIN) => {
    const raw = typeof body === "string" || body === undefined;
    const res = await fetch(new URL(path, server.url), {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(!raw && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: raw ? body : JSON.stringify(body) }),
    });
    const text = await res.text();
    return {
      status: res.status,
      data: res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text,
    };
  };
  const upload = (id: string, name = `${id}.txt`, body = `the bytes of ${id}`, token = ADMIN) =>
    call("POST", `/api/files?${new URLSearchParams({ id, name })}`, body, token);
  const exported = async (query = ""): Promise<ExportArchive> =>
    (await call("GET", `/api/export${query}`)).data;
  const member = (name: string) =>
    server.run(
      Effect.flatMap(Store, (s) =>
        Effect.gen(function* () {
          const { id } = yield* s.createUser(name, MEMBER_ROLE_ID);
          yield* s.createToken({
            owner_id: id,
            name,
            token_hash: hashOpaqueToken(name),
            scopes: MEMBER_SCOPES,
            author: null,
            caller: null,
            allowed_clients: [],
            expires_at: null,
            limit: null,
          });
          return { id, token: name };
        }),
      ),
    );
  return { server, call, upload, exported, member };
}

const ids = (files: readonly { id: string }[]) => files.map(({ id }) => id).toSorted();

describe("what an export lists", () => {
  test("every file of a whole one, by what it is and never its bytes", async () => {
    const { upload, exported } = await boot();
    await upload("file-0001", "Relatório.txt", "hello");
    const { files } = await exported();
    expect(files).toEqual([
      {
        id: "file-0001",
        name: "Relatório.txt",
        type: "text/plain",
        bytes: 5,
        sha256: new Bun.CryptoHasher("sha256").update("hello").digest("hex"),
        created_at: expect.any(String),
      },
    ]);
  });

  test("of a narrowed one, only the files its notes mention, now or in the history it holds", async () => {
    const { call, upload, exported } = await boot();
    for (const id of ["file-now1", "file-then", "file-else"]) await upload(id);
    const at = "2026-01-02T00:00:00.000Z";
    const then = { title: "", body: "[a](/api/files/file-then)", tags: ["x"], author: "human" };
    await call("POST", "/api/import", {
      format: "pad-export",
      version: 2,
      notes: [
        {
          id: "note-0001",
          body: "![b](/api/files/file-now1)",
          tags: ["x"],
          revisions: [{ ...then, updated_at: at }],
        },
        { id: "note-0002", body: "[a](/api/files/file-else)", tags: ["y"] },
      ],
    });
    expect(ids((await exported("?tag=x")).files)).toEqual(["file-now1", "file-then"]);
    expect(ids((await exported("?tag=x&history=false")).files)).toEqual(["file-now1"]);
    expect(ids((await exported()).files)).toEqual(["file-else", "file-now1", "file-then"]);
  });

  test("another account's files are in neither its export nor its backup", async () => {
    const memory = memoryBucket();
    const { server, upload, exported, member } = await boot({}, memory);
    const mia = await member("mia-token");
    await upload("file-mine");
    await upload("file-hers", undefined, undefined, mia.token);
    expect(ids((await exported()).files)).toEqual(["file-mine"]);
    await server.run(Effect.flatMap(Store, (s) => takeBackup(s, memory.bucket)));
    const listed = [...memory.objects]
      .filter(([key]) => key.startsWith("backups/"))
      .map(([key, data]) => {
        const archive = JSON.parse(
          new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(data))),
        ) as ExportArchive;
        return [key.includes(mia.id), ids(archive.files)];
      });
    expect(listed).toHaveLength(2);
    expect(listed).toContainEqual([false, ["file-mine"]]);
    expect(listed).toContainEqual([true, ["file-hers"]]);
  });
});

describe("what an import brings back", () => {
  test("after the database is lost, each file whose bytes are still in the bucket", async () => {
    const memory = memoryBucket();
    const before = await boot({}, memory);
    await before.upload("file-0001", "a.txt", "hello");
    const archive = await before.exported();

    const after = await boot({}, memory);
    const { data } = await after.call("POST", "/api/import", archive);
    expect(data).toMatchObject({ files: { created: 1, skipped: 0 }, failed: [] });
    expect((await after.call("GET", "/api/files/file-0001")).data).toBe("hello");
    expect((await after.exported()).files).toEqual(archive.files);
    // Known for the same upload as before, so repeating it is no conflict.
    expect((await after.upload("file-0001", "a.txt", "hello")).status).toBe(200);
  });

  test("nothing the second time, or for a file that is here", async () => {
    const { call, upload, exported } = await boot();
    await upload("file-0001");
    const archive = await exported();
    const { data } = await call("POST", "/api/import", archive);
    expect(data).toMatchObject({ files: { created: 0, skipped: 1 }, failed: [] });
    expect((await exported()).files).toEqual(archive.files);
  });

  test("the notes all the same when a file's bytes aren't here, naming the file", async () => {
    const from = await boot();
    await from.upload("file-0001", "Plan.txt");
    await from.call("POST", "/api/notes", { body: "[Plan](/api/files/file-0001)" });
    const archive = await from.exported();

    for (const [memory, error] of [
      [memoryBucket(), "fileNotFound"],
      [null, "filesDisabled"],
    ] as const) {
      const into = await boot({}, memory);
      const { data } = await into.call("POST", "/api/import", archive);
      expect(data).toMatchObject({ created: 1, files: { created: 0, skipped: 0 } });
      expect(data.failed).toMatchObject([{ part: "file", id: "file-0001", error }]);
      expect(data.failed[0].message).toContain("Plan.txt");
      expect((await into.exported()).files).toEqual([]);
    }
  });

  test("the notes when the bucket is down, and the files when imported again", async () => {
    const memory = memoryBucket();
    const before = await boot({}, memory);
    await before.upload("file-0001");
    await before.call("POST", "/api/notes", { body: "a note" });
    const archive = await before.exported();

    const after = await boot({}, memory);
    memory.state.down = true;
    const down = (await after.call("POST", "/api/import", archive)).data;
    expect(down).toMatchObject({
      created: 1,
      failed: [{ part: "file", error: "filesUnavailable" }],
    });
    memory.state.down = false;
    const up = (await after.call("POST", "/api/import", archive)).data;
    expect(up).toMatchObject({ created: 0, files: { created: 1 }, failed: [] });
  });

  test("never another account's file, whatever the archive says", async () => {
    const memory = memoryBucket();
    const { call, upload, exported, member } = await boot({}, memory);
    const mia = await member("mia-token");
    await upload("file-mine", "secret.txt", "secret");
    const archive = await exported();
    for (const id of ["file-mine", `../${DEFAULT_OWNER_ID}/file-mine`]) {
      const files = archive.files.map((f) => ({ ...f, id }));
      const { data } = await call("POST", "/api/import", { ...archive, files }, mia.token);
      expect(data.failed).toMatchObject([{ part: "file" }]);
      expect(data.files?.created ?? 0).toBe(0);
    }
    expect((await call("GET", "/api/files/file-mine", undefined, mia.token)).status).toBe(404);
  });

  test("no more than the account has room for", async () => {
    const memory = memoryBucket();
    const before = await boot({}, memory);
    await before.upload("file-0001", "a.txt", "12345678");
    await before.upload("file-0002", "b.txt", "12345678");
    const archive = await before.exported();
    const after = await boot({ fileLimits: { maxBytes: 10, quotaBytes: 10 } }, memory);
    const { data } = await after.call("POST", "/api/import", archive);
    expect(data).toMatchObject({
      files: { created: 1, skipped: 0 },
      failed: [{ part: "file", error: "fileQuotaReached" }],
    });
  });

  test("a file that can't be read as one fails alone, by its place in the list", async () => {
    const memory = memoryBucket();
    const before = await boot({}, memory);
    await before.upload("file-0001");
    const archive = await before.exported();
    const [good] = archive.files;
    const bad = [
      "x",
      { ...good, name: "run.exe" },
      { ...good, name: "../a.txt" },
      { ...good, sha256: "no" },
    ];
    const after = await boot({}, memory);
    const { data } = await after.call("POST", "/api/import", { ...archive, files: [...bad, good] });
    expect(data.files).toEqual({ created: 1, skipped: 0 });
    expect(data.failed.map((f: { position: number }) => f.position)).toEqual([1, 2, 3, 4]);
  });
});
