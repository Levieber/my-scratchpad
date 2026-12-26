// Files over HTTP: what is accepted, who may read it, and what is left when the bucket fails.
import { afterEach, describe, expect, test } from "bun:test";

import { memoryBucket, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";

import { Store } from "@/app/storage/store";
import { MEMBER_SCOPES, type Scope } from "@/modules/access/domain/scopes";
import { hashOpaqueToken } from "@/modules/access/server/auth";
import { DEFAULT_OWNER_ID, MEMBER_ROLE_ID } from "@/modules/access/storage/users";

const ADMIN = "admin-token-for-tests";
const servers: TestServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

async function boot(options: Parameters<typeof testServer>[0] = {}) {
  const memory = memoryBucket();
  const server = await testServer({ token: ADMIN, bucket: memory.bucket, ...options });
  servers.push(server);
  const call = (path: string, init: RequestInit = {}, token = ADMIN) =>
    fetch(new URL(path, server.url), {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) },
    });
  const upload = (query: Record<string, string>, body: BodyInit = "hello", token = ADMIN) =>
    call(`/api/files?${new URLSearchParams(query)}`, { method: "POST", body }, token);
  const list = async (token = ADMIN) => (await call("/api/files", {}, token)).json();
  /** A token of a new member's, or of `owner`'s, holding `scopes`. */
  const tokenOf = async (name: string, scopes: readonly Scope[] = MEMBER_SCOPES, owner?: string) =>
    server.run(
      Effect.flatMap(Store, (s) =>
        Effect.gen(function* () {
          const owner_id = owner ?? (yield* s.createUser(name, MEMBER_ROLE_ID)).id;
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
  return { ...memory, server, call, upload, list, tokenOf };
}

const codeOf = async (res: Response) => [res.status, (await res.json()).error];

test("the documentation says the limits this server has, in either language", async () => {
  const notesPage = async (options: Parameters<typeof boot>[0], lang: string) => {
    const { call } = await boot(options);
    return (await (await call(`/api/docs/notes?lang=${lang}`)).json()).app;
  };
  const small = { fileLimits: { maxBytes: 3 * 1024 ** 2, quotaBytes: 50 * 1024 ** 2 } };
  for (const lang of ["en", "pt-BR"]) {
    expect(await notesPage({}, lang)).toMatch(/10 MB.* 1 GB/);
    expect(await notesPage(small, lang)).toMatch(/3 MB.* 50 MB/);
  }
});

describe("uploading and reading", () => {
  test("a file comes back byte for byte, under its name, a PDF for the browser to show", async () => {
    const { upload, call, list } = await boot();
    const bytes = new Uint8Array([0, 255, 10, 13, 60, 115]);
    const res = await upload({ name: "Relatório.pdf" }, bytes);
    expect(res.status).toBe(201);
    const file = await res.json();
    expect(file).toMatchObject({ name: "Relatório.pdf", type: "application/pdf", bytes: 6 });
    expect(file.url).toBe(`/api/files/${file.id}`);
    expect(res.headers.get("location")).toBe(file.url);

    const read = await call(file.url);
    expect(await read.bytes()).toEqual(bytes);
    expect(read.headers.get("content-type")).toBe("application/pdf");
    expect(read.headers.get("content-disposition")).toStartWith("inline;");
    expect(read.headers.get("x-content-type-options")).toBe("nosniff");
    expect(read.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(read.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(await list()).toMatchObject({ enabled: true, used_bytes: 6, files: [file] });
  });

  test("what can't be kept is refused with its reason, and takes no room", async () => {
    const { upload, list, objects } = await boot({ fileLimits: { maxBytes: 8, quotaBytes: 100 } });
    expect(await codeOf(await upload({ name: "a.html" }))).toEqual([415, "fileTypeRefused"]);
    expect(await codeOf(await upload({ name: "../a.txt" }))).toEqual([400, "invalidParam"]);
    expect(await codeOf(await upload({ name: "a.txt", id: "../../x" }))).toEqual([
      400,
      "invalidParam",
    ]);
    expect(await codeOf(await upload({ name: "a.txt" }, ""))).toEqual([400, "emptyFile"]);
    expect(await codeOf(await upload({ name: "a.txt" }, "123456789"))).toEqual([
      413,
      "fileTooLarge",
    ]);
    // Sent in pieces, a body declares no length to refuse it by.
    const pieces = new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(6));
        c.enqueue(new Uint8Array(6));
        c.close();
      },
    });
    expect(await codeOf(await upload({ name: "a.txt" }, pieces))).toEqual([413, "fileTooLarge"]);
    expect((await upload({ name: "a.txt" }, "12345678")).status).toBe(201);
    expect((await list()).used_bytes).toBe(8);
    expect(objects.size).toBe(1);
  });

  test("a file over the default body limit is accepted up to its own", async () => {
    const { upload } = await boot();
    expect((await upload({ name: "a.zip" }, new Uint8Array(3 * 1024 * 1024))).status).toBe(201);
  });

  test("uploads sent together can't pass the quota together", async () => {
    const { bucket, objects } = memoryBucket();
    // Every write waits until all six are refused or on their way, so none finishes before another
    // is decided.
    const decided = Promise.withResolvers<void>();
    let count = 0;
    const decide = () => void (++count === 6 && decided.resolve());
    const { upload, list } = await boot({
      fileLimits: { maxBytes: 10, quotaBytes: 25 },
      bucket: {
        ...bucket,
        write: async (...sent) => {
          decide();
          await decided.promise;
          return bucket.write(...sent);
        },
      },
    });
    const sent = await Promise.all(
      Array.from({ length: 6 }, async (_, i) => {
        const res = await upload({ name: `${i}.txt` }, "0123456789");
        if (!res.ok) decide();
        return res;
      }),
    );
    expect(sent.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([
      201, 201, 409, 409, 409, 409,
    ]);
    expect((await sent.find((r) => r.status === 409)!.json()).error).toBe("fileQuotaReached");
    expect((await list()).used_bytes).toBe(20);
    expect(objects.size).toBe(2);
  });

  test("an upload sent again is the same file; other bytes under its id are refused", async () => {
    const { upload, call, list } = await boot();
    const first = await upload({ name: "a.txt", id: "chosen-id" });
    const again = await upload({ name: "a.txt", id: "chosen-id" });
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(await again.json()).toEqual(await first.json());
    expect(await codeOf(await upload({ name: "a.txt", id: "chosen-id" }, "other"))).toEqual([
      409,
      "fileExists",
    ]);
    expect(await (await call("/api/files/chosen-id")).text()).toBe("hello");
    expect((await list()).files).toHaveLength(1);
  });
});

describe("uploading an image", () => {
  const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

  test("it is kept as WebP under a name that says so, and shown rather than saved", async () => {
    const { upload, call, list } = await boot();
    const png = new Uint8Array(await new Bun.Image(PIXEL).png().bytes());
    const file = await (await upload({ name: "Screenshot 1.png" }, png)).json();
    expect(file).toMatchObject({ name: "Screenshot 1.webp", type: "image/webp" });
    const read = await call(file.url);
    const bytes = await read.bytes();
    expect((await new Bun.Image(bytes).metadata()).format).toBe("webp");
    expect(read.headers.get("content-type")).toBe("image/webp");
    expect(read.headers.get("content-disposition")).toStartWith("inline;");
    // The space it takes is what is kept, not what was sent.
    expect(await list()).toMatchObject({
      used_bytes: bytes.length,
      files: [{ bytes: bytes.length }],
    });
  });

  test("sent again it is the same file, though what is kept isn't what was sent", async () => {
    const { upload } = await boot();
    const first = await upload({ name: "a.gif", id: "chosen-id" }, PIXEL);
    const again = await upload({ name: "a.gif", id: "chosen-id" }, PIXEL);
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(await again.json()).toEqual(await first.json());
  });

  test("one that can't be read, or is too large to decode, is refused and takes no room", async () => {
    const { upload, list, objects } = await boot();
    expect(await codeOf(await upload({ name: "a.png" }, "<script>"))).toEqual([
      400,
      "imageUnreadable",
    ]);
    const huge = Buffer.from(await new Bun.Image(PIXEL).png().bytes());
    huge.writeUInt32BE(60_000, 16);
    huge.writeUInt32BE(60_000, 20);
    expect(await codeOf(await upload({ name: "a.png" }, huge))).toEqual([413, "fileTooLarge"]);
    expect(await list()).toMatchObject({ used_bytes: 0, files: [] });
    expect(objects.size).toBe(0);
  });
});

describe("another account's file", () => {
  test("is a 404 like one that doesn't exist, for a member and an admin alike", async () => {
    const { upload, call, list, tokenOf } = await boot();
    const ana = await tokenOf("ana-token");
    const bia = await tokenOf("bia-token");
    const { id } = await (await upload({ name: "secret.txt" }, "ana's", ana)).json();
    for (const other of [bia, ADMIN]) {
      const res = await call(`/api/files/${id}`, {}, other);
      const missing = await call("/api/files/no-such-file", {}, other);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(await missing.json());
      expect(await list(other)).toMatchObject({ used_bytes: 0, files: [] });
    }
  });

  test("shares neither its id nor its space with this one's", async () => {
    const { upload, call, tokenOf } = await boot({ fileLimits: { maxBytes: 5, quotaBytes: 5 } });
    const ana = await tokenOf("ana-token");
    const bia = await tokenOf("bia-token");
    expect((await upload({ name: "a.txt", id: "same-id-x" }, "ana's", ana)).status).toBe(201);
    expect((await upload({ name: "b.txt", id: "same-id-x" }, "bia's", bia)).status).toBe(201);
    expect(await (await call("/api/files/same-id-x", {}, ana)).text()).toBe("ana's");
    expect(await (await call("/api/files/same-id-x", {}, bia)).text()).toBe("bia's");
  });

  test("needs a credential holding the scope", async () => {
    const { server, upload, call, tokenOf } = await boot();
    const { url } = await (await upload({ name: "a.txt" })).json();
    expect((await fetch(new URL(url, server.url))).status).toBe(401);
    const notes = await tokenOf("notes-only", ["notes:read:self"], DEFAULT_OWNER_ID);
    const reader = await tokenOf("reader", ["files:read:self"], DEFAULT_OWNER_ID);
    expect((await call(url, {}, notes)).status).toBe(403);
    expect((await call(url, {}, reader)).status).toBe(200);
    const refused = await upload({ name: "a.txt" }, "x", reader);
    expect(refused.status).toBe(403);
    expect((await refused.json()).message).toContain("files:write:self");
  });
});

describe("the files of a note", () => {
  test("are those its text mentions now, and another account's note is one that never was", async () => {
    const { upload, call, tokenOf } = await boot();
    for (const id of ["file-0001", "file-0002"]) await upload({ name: `${id}.txt`, id });
    const send = (method: string, path: string, body: object) =>
      call(path, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const text = "[a](/api/files/file-0001) and [gone](/api/files/file-0009)";
    await send("POST", "/api/notes", { id: "note-0001", body: text });
    const ids = async () =>
      (await (await call("/api/files?note=note-0001")).json()).files.map(
        (f: { id: string }) => f.id,
      );
    expect(await ids()).toEqual(["file-0001"]);
    await send("PATCH", "/api/notes/note-0001", { body: "![b](/api/files/file-0002)" });
    expect(await ids()).toEqual(["file-0002"]);
    const other = await tokenOf("other");
    const asked = await call("/api/files?note=note-0001", {}, other);
    expect(await codeOf(asked)).toEqual([404, "noteNotFound"]);
  });
});

describe("when the bucket fails", () => {
  test("a failed upload leaves no file and no room taken, and can be sent again", async () => {
    const { upload, list, state, server } = await boot();
    state.down = true;
    const res = await upload({ name: "private-name.txt", id: "chosen-id" });
    expect(await codeOf(res)).toEqual([502, "filesUnavailable"]);
    expect(await list()).toMatchObject({ used_bytes: 0, files: [] });
    expect(JSON.stringify(server.logs)).not.toContain("private-name");
    state.down = false;
    expect((await upload({ name: "a.txt", id: "chosen-id" })).status).toBe(201);
  });

  test("a file whose bytes are gone is an outage, not a file that never was", async () => {
    const { upload, call, objects } = await boot();
    const { url } = await (await upload({ name: "a.txt" })).json();
    objects.clear();
    expect(await codeOf(await call(url))).toEqual([502, "filesUnavailable"]);
  });

  test("a file on its way isn't listed or read until its bytes have arrived", async () => {
    const { bucket } = memoryBucket();
    const arrived = Promise.withResolvers<void>();
    const writing = Promise.withResolvers<void>();
    const { upload, call, list } = await boot({
      bucket: {
        ...bucket,
        write: async (...sent) => {
          writing.resolve();
          await arrived.promise;
          return bucket.write(...sent);
        },
      },
    });
    const sent = upload({ name: "a.txt", id: "chosen-id" });
    await writing.promise;
    expect((await call("/api/files/chosen-id")).status).toBe(404);
    expect(await list()).toMatchObject({ used_bytes: 5, files: [] });
    arrived.resolve();
    expect((await sent).status).toBe(201);
    expect((await list()).files).toHaveLength(1);
  });

  test("without a bucket the list says so and an upload is refused", async () => {
    const { upload, list } = await boot({ bucket: undefined });
    expect((await list()).enabled).toBe(false);
    expect(await codeOf(await upload({ name: "a.txt" }))).toEqual([503, "filesDisabled"]);
  });
});

describe("a shared note's files, for whoever holds its link", () => {
  async function shared() {
    const booted = await boot();
    const { call, upload } = booted;
    const send = (path: string, method: string, body: unknown, token?: string) =>
      call(
        path,
        { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } },
        token,
      );
    const share = async (body: string, token?: string) => {
      const note = await (await send("/api/notes", "POST", { body }, token)).json();
      const made = await (await send(`/api/notes/${note.id}/share`, "POST", {}, token)).json();
      return { id: note.id as string, secret: made.share.token as string };
    };
    /** As a visitor: no token, and the secret in its header. */
    const visit = (path: string, secret?: string) =>
      fetch(new URL(path, booted.server.url), {
        headers: secret === undefined ? {} : { "x-pad-link": secret },
      });
    await upload({ name: "plan.pdf", id: "shown-file" }, "the plan");
    return { ...booted, send, share, visit };
  }
  const FILE = "/api/shared/files/shown-file";

  test("are listed with it and read with its secret, kept nowhere on the way", async () => {
    const { share, visit } = await shared();
    const { secret } = await share(
      "[plan](/api/files/shown-file) and [gone](/api/files/never-was)",
    );
    expect((await (await visit("/api/shared/note", secret)).json()).files).toEqual([
      { id: "shown-file", name: "plan.pdf", type: "application/pdf", bytes: 8 },
    ]);
    const res = await visit(FILE, secret);
    expect([res.status, await res.text()]).toEqual([200, "the plan"]);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-disposition")).toStartWith("inline;");
    // The link opens the shared address alone.
    expect((await visit("/api/files/shown-file", secret)).status).toBe(401);
  });

  test("are none without the secret, with a wrong one, or once it is revoked", async () => {
    const { share, visit, call } = await shared();
    const { id, secret } = await share("[plan](/api/files/shown-file)");
    for (const wrong of [undefined, "", "x".repeat(43)])
      expect(await codeOf(await visit(FILE, wrong))).toEqual([404, "shareNotFound"]);
    await call(`/api/notes/${id}/share`, { method: "DELETE" });
    expect(await codeOf(await visit(FILE, secret))).toEqual([404, "shareNotFound"]);
  });

  test("are only those its text shows now, whatever else the account keeps", async () => {
    const { share, visit, send } = await shared();
    const other = await share("Nothing here");
    expect(await codeOf(await visit(FILE, other.secret))).toEqual([404, "fileNotFound"]);
    // A block's search is the owner's: a visitor isn't shown it, nor the file it names.
    const hidden = await share('```pad-view\nq = "/api/files/shown-file"\n```');
    expect((await (await visit("/api/shared/note", hidden.secret)).json()).files).toEqual([]);
    expect(await codeOf(await visit(FILE, hidden.secret))).toEqual([404, "fileNotFound"]);
    // Nor what another note says, shared with this one or not.
    const linking = await share("See [[Plans]]");
    await share("# Plans\n[plan](/api/files/shown-file)");
    expect(await codeOf(await visit(FILE, linking.secret))).toEqual([404, "fileNotFound"]);
    // Taken out of the text, it is no longer shown, though its history has it.
    const { id, secret } = await share("[plan](/api/files/shown-file)");
    await send(`/api/notes/${id}`, "PATCH", { body: "No plan" });
    expect(await codeOf(await visit(FILE, secret))).toEqual([404, "fileNotFound"]);
  });

  test("are never another account's, even when the text names one", async () => {
    const { share, visit, tokenOf } = await shared();
    const bruno = await tokenOf("bruno");
    const { secret } = await share("[mine?](/api/files/shown-file)", bruno);
    expect((await (await visit("/api/shared/note", secret)).json()).files).toEqual([]);
    expect(await codeOf(await visit(FILE, secret))).toEqual([404, "fileNotFound"]);
  });
});
