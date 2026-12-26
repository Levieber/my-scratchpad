import { afterEach, describe, expect, test } from "bun:test";
// Sending a file in parts: whatever is cut, repeated or lost on the way, the file is whole or there
// is none, and what has arrived isn't sent again.
import { createHash } from "node:crypto";

import { law } from "@test/laws";
import { memoryBucket, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as fc from "fast-check";

import { Store } from "@/app/storage/store";
import { hashOpaqueToken } from "@/modules/access/server/auth";
import { PART_BYTES } from "@/modules/files/domain/files";
import { cleanUpFiles } from "@/modules/files/server/clean-up";

const ADMIN = "admin-token-for-tests";
const PIXEL = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const servers: TestServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

/** Two whole parts and a short one, no two alike. */
const FILE = new Uint8Array(PART_BYTES * 2 + 100).map((_, i) => (i * 7 + (i >> 12)) % 251);
const partOf = (file: Uint8Array, n: number) => file.slice(n * PART_BYTES, (n + 1) * PART_BYTES);

async function serve(options: Parameters<typeof testServer>[0] = {}) {
  const memory = memoryBucket();
  const server = await testServer({ token: ADMIN, bucket: memory.bucket, ...options });
  servers.push(server);
  return { memory, server };
}

/** What sends the file `id`; `on` a server that is there already, as starting one takes longest. */
async function boot(
  options: Parameters<typeof testServer>[0] = {},
  {
    id: fileId = "file-0001",
    on = serve(options),
  }: { id?: string; on?: ReturnType<typeof serve> } = {},
) {
  const { memory, server } = await on;
  const call = async (method: string, path: string, body?: BodyInit | object, token = ADMIN) => {
    const raw = body === undefined || typeof body === "string" || body instanceof Uint8Array;
    const res = await fetch(new URL(`/api/files${path}`, server.url), {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(!raw && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: raw ? (body as BodyInit) : JSON.stringify(body) }),
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : undefined };
  };
  const start = (file: Uint8Array = FILE, more: object = {}, token = ADMIN) =>
    call(
      "POST",
      "/uploads",
      {
        id: fileId,
        name: "a.txt",
        bytes: file.byteLength,
        sha256: createHash("sha256").update(file).digest("hex"),
        ...more,
      },
      token,
    );
  const part = (n: number, body = partOf(FILE, n), token = ADMIN) =>
    call("PUT", `/uploads/${fileId}/parts/${n}`, body, token);
  const complete = (token = ADMIN) => call("POST", `/uploads/${fileId}/complete`, undefined, token);
  const kept = async (id = fileId) => {
    const res = await fetch(new URL(`/api/files/${id}`, server.url), {
      headers: { authorization: `Bearer ${ADMIN}` },
    });
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : res.status;
  };
  const used = async () => (await call("GET", "")).data.used_bytes;
  const clean = () =>
    server.run(Effect.flatMap(Store, (s) => cleanUpFiles(s, memory.bucket, memory.bucket)));
  const sql = (f: (sql: SqlClient.SqlClient) => Effect.Effect<unknown, unknown>) =>
    server.run(Effect.flatMap(SqlClient.SqlClient, f) as Effect.Effect<unknown>);
  const parts = () => [...memory.objects.keys()].filter((key) => key.startsWith("uploads/"));
  return { ...memory, server, call, start, part, complete, kept, used, clean, sql, parts };
}
const codeOf = ({ status, data }: { status: number; data: { error?: string } }) => [
  status,
  data.error,
];

type Step = "start" | "0" | "1" | "2" | "complete" | "lose" | "clean";
let shared: ReturnType<typeof serve> | undefined;
let runs = 0;

type State = "whole" | "refused-early" | "resumed" | "part-lost";

law<Step[], void, State>("files: sending one in parts", {
  statement:
    "After any order of steps, repeated or left out, the file is there only once every part has arrived and it was completed, and then byte for byte; until then it can't be read, and the upload says exactly which parts are missing.",
  authority: "docs/storage.md, Sending in parts",
  limits: "One client and one file of three parts; two at once is a test of its own.",
  inputs: fc
    .array(fc.constantFrom<Step>("start", "0", "1", "2", "complete", "lose", "clean"), {
      maxLength: 14,
    })
    .map((steps) => ["start" as const, ...steps]),
  states: ["whole", "refused-early", "resumed", "part-lost"],
  constructed: [
    {
      name: "cut after two parts, it goes on with the third",
      enters: ["resumed", "refused-early", "whole"],
      input: ["start", "2", "0", "complete", "start", "1", "complete", "complete", "start"],
    },
    {
      name: "a part the bucket lost is asked for again",
      enters: ["part-lost", "whole"],
      input: ["start", "0", "1", "2", "lose", "complete", "0", "complete"],
    },
  ],
  runs: 12,
  check: async (steps, reach) => {
    if (!servers.length) shared = serve();
    const id = `file-${String(++runs).padStart(4, "0")}`;
    const first = `uploads/owner/${id}/0`;
    const { start, part, complete, kept, call, objects, clean } = await boot(
      {},
      { id, on: shared! },
    );
    const recorded = new Set<number>();
    let done = false;
    for (const step of steps) {
      const missing = [0, 1, 2].filter((n) => !recorded.has(n));
      if (step === "start") {
        if (!done && recorded.size) reach("resumed");
        expect((await start()).data.missing).toEqual(done ? [] : missing);
      } else if (step === "lose") objects.delete(first);
      else if (step === "clean") await clean();
      else if (step === "complete") {
        const lost = !objects.has(first);
        const { status, data } = await complete();
        if (done) expect(status).toBe(200);
        else if (missing.length || lost) {
          expect([status, data.error]).toEqual([409, "uploadIncomplete"]);
          reach("refused-early");
          if (!missing.length) {
            reach("part-lost");
            recorded.delete(0);
          }
        } else {
          expect(status).toBe(201);
          done = true;
          reach("whole");
        }
      } else {
        const { status, data } = await part(Number(step));
        if (done) expect(data.error).toBe("uploadNotFound");
        else {
          recorded.add(Number(step));
          expect([status, data.missing]).toEqual([200, missing.filter((n) => n !== +step)]);
        }
      }
      const now = await kept();
      if (done) expect(Buffer.compare(now as Uint8Array, FILE)).toBe(0);
      else {
        expect(now).toBe(404);
        const { files } = (await call("GET", "")).data;
        expect(files.filter((f: { id: string }) => f.id === id)).toEqual([]);
      }
    }
  },
});

const sendAll = async ({ start, part }: Awaited<ReturnType<typeof boot>>) => {
  await start();
  await Promise.all([0, 1, 2].map((n) => part(n)));
};

describe("sending in parts", () => {
  test("a part cut half way counts for nothing, and the ones before it stay", async () => {
    const app = await boot();
    await app.start();
    await app.part(0);
    const cut = new AbortController();
    const sending = fetch(new URL("/api/files/uploads/file-0001/parts/1", app.server.url), {
      method: "PUT",
      headers: { authorization: `Bearer ${ADMIN}` },
      signal: cut.signal,
      body: new ReadableStream({
        async start(out) {
          out.enqueue(partOf(FILE, 1).slice(0, 1000));
          await Bun.sleep(50);
          cut.abort();
        },
      }),
    });
    await expect(sending).rejects.toThrow();
    expect((await app.call("GET", "/uploads/file-0001")).data.missing).toEqual([1, 2]);
  });

  test("the parts leave the bucket once the file is whole, and its room is its own size", async () => {
    const app = await boot();
    await sendAll(app);
    expect(app.parts()).toHaveLength(3);
    expect((await app.complete()).data).toMatchObject({ name: "a.txt", bytes: FILE.byteLength });
    expect([app.parts(), await app.used()]).toEqual([[], FILE.byteLength]);
  });

  test("completed twice at once, it is one file and both hear so", async () => {
    const app = await boot();
    await sendAll(app);
    const both = await Promise.all([app.complete(), app.complete()]);
    expect(both.every(({ status }) => status === 200 || status === 201)).toBe(true);
    expect((await app.call("GET", "")).data.files).toHaveLength(1);
  });

  test("a part of another size, or that the file doesn't have, is refused", async () => {
    const { start, part } = await boot();
    await start();
    expect(codeOf(await part(0, new Uint8Array(10)))).toEqual([400, "invalidBody"]);
    expect(codeOf(await part(2, partOf(FILE, 0)))).toEqual([400, "invalidBody"]);
    expect(codeOf(await part(3, new Uint8Array(1)))).toEqual([400, "invalidParam"]);
    expect(codeOf(await part(0.5, new Uint8Array(1)))).toEqual([400, "invalidParam"]);
  });

  test("parts that don't make the file announced are all asked for again", async () => {
    const app = await boot();
    await sendAll(app);
    await app.part(1, new Uint8Array(PART_BYTES));
    expect(codeOf(await app.complete())).toEqual([409, "uploadDamaged"]);
    expect((await app.start()).data.missing).toEqual([0, 1, 2]);
    expect(await app.kept()).toBe(404);
  });

  test("what a file sent whole is refused for is refused before a part is sent", async () => {
    const { start, used } = await boot({ fileLimits: { maxBytes: 3e6, quotaBytes: 4e6 } });
    expect(codeOf(await start(FILE, { name: "a.exe" }))).toEqual([415, "fileTypeRefused"]);
    expect(codeOf(await start(FILE, { bytes: 3e6 + 1 }))).toEqual([413, "fileTooLarge"]);
    expect(codeOf(await start(FILE, { bytes: 0 }))).toEqual([400, "invalidBody"]);
    expect(codeOf(await start(FILE, { id: "../x" }))).toEqual([400, "invalidBody"]);
    expect(codeOf(await start(FILE, { sha256: "x" }))).toEqual([400, "invalidBody"]);
    expect(await used()).toBe(0);
    await start();
    expect(codeOf(await start(FILE, { id: "file-0002" }))).toEqual([409, "fileQuotaReached"]);
    expect(codeOf(await start(FILE, { sha256: "a".repeat(64) }))).toEqual([409, "fileExists"]);
  });

  test("an image is converted once whole; one that can't be read ends the upload", async () => {
    const app = await boot();
    const image = new Uint8Array(await new Bun.Image(Buffer.from(PIXEL, "base64")).png().bytes());
    const send = async (bytes: Uint8Array) => {
      await app.start(bytes, { name: "a.png" });
      for (let n = 0; n * PART_BYTES < bytes.byteLength; n++) await app.part(n, partOf(bytes, n));
      return app.complete();
    };
    expect(codeOf(await send(new Uint8Array(50).fill(1)))).toEqual([400, "imageUnreadable"]);
    expect(await app.used()).toBe(0);
    const { data } = await send(image);
    expect(data).toMatchObject({ name: "a.webp", type: "image/webp" });
    expect(await app.used()).toBe(data.bytes);
  });

  test("a bucket that fails while completing leaves the parts, so only that step is repeated", async () => {
    const app = await boot();
    await sendAll(app);
    const { write } = app.bucket;
    app.bucket.write = () => Promise.reject(new Error("bucket down"));
    expect(codeOf(await app.complete())).toEqual([502, "filesUnavailable"]);
    app.bucket.write = write;
    expect((await app.start()).data.missing).toEqual([]);
    expect((await app.complete()).status).toBe(201);
  });

  test("the same file sent whole ends the upload in parts, and the other way round", async () => {
    const app = await boot();
    await app.start();
    await app.part(0);
    expect((await app.call("POST", "?id=file-0001&name=a.txt", FILE)).status).toBe(201);
    expect((await app.start()).data.missing).toEqual([]);
    expect((await app.complete()).status).toBe(200);
    await app.clean();
    expect(app.parts()).toEqual([]);
  });
});

describe("an upload left unfinished", () => {
  const hoursAgo = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString();

  test("is given up a day after its last part, with its parts and its room", async () => {
    const app = await boot();
    await app.start();
    await app.sql((q) => q`UPDATE files SET unused_at = ${hoursAgo(30)}`);
    await app.part(0);
    await app.clean();
    expect(app.parts()).toHaveLength(1);
    await app.sql((q) => q`UPDATE files SET unused_at = ${hoursAgo(25)}`);
    await app.clean();
    expect([app.parts(), await app.used()]).toEqual([[], 0]);
    expect(codeOf(await app.part(1))).toEqual([404, "uploadNotFound"]);
    expect((await app.start()).data.missing).toEqual([0, 1, 2]);
  });

  test("cancelled, gives its room back at once and its parts at the next clean-up", async () => {
    const app = await boot();
    await app.start();
    await app.part(0);
    expect((await app.call("DELETE", "/uploads/file-0001")).status).toBe(204);
    expect(await app.used()).toBe(0);
    await app.clean();
    expect(app.parts()).toEqual([]);
  });
});

test("another account neither sees, adds to nor completes an upload, and erased, takes its parts", async () => {
  const app = await boot();
  const id = await app.server.run(
    Effect.flatMap(Store, (s) =>
      Effect.gen(function* () {
        const user = yield* s.createUser("other");
        yield* s.createToken({
          owner_id: user.id,
          name: "other",
          token_hash: hashOpaqueToken("other"),
          scopes: ["files:read:self", "files:write:self"],
          author: null,
          caller: null,
          allowed_clients: [],
          expires_at: null,
          limit: null,
        });
        return user.id;
      }),
    ),
  );
  await sendAll(app);
  const none = [404, "uploadNotFound"];
  expect(codeOf(await app.part(0, partOf(FILE, 0), "other"))).toEqual(none);
  expect(codeOf(await app.complete("other"))).toEqual(none);
  for (const method of ["GET", "DELETE"])
    expect(codeOf(await app.call(method, "/uploads/file-0001", undefined, "other"))).toEqual(none);

  expect((await app.start(FILE, {}, "other")).data.missing).toEqual([0, 1, 2]);
  await app.part(0, partOf(FILE, 0), "other");
  await app.server.run(
    Effect.flatMap(Store, (s) => s.forUser(id).forgetParts("file-0001", [0, 1, 2])),
  );
  expect((await app.start()).data.missing).toEqual([]);
  const gone = await fetch(new URL(`/api/users/${id}?purge=true`, app.server.url), {
    method: "DELETE",
    headers: { authorization: `Bearer ${ADMIN}` },
  });
  expect(gone.status).toBe(204);
  expect(app.parts().toSorted()).toEqual([0, 1, 2].map((n) => `uploads/owner/file-0001/${n}`));
  expect((await app.complete()).status).toBe(201);
});
