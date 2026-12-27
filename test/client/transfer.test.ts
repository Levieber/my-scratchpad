import { afterEach, describe, expect, test } from "bun:test";
import { connect, createServer, type Socket } from "node:net";

import { answersFor, memoryBucket, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";

import { Client } from "@/client/client";
import { TransferWaits } from "@/client/files";
import { exportWithFiles, importFile } from "@/client/transfer";
import { ARCHIVE_VERSION } from "@/modules/data/domain/archive";
import type { Revision } from "@/shared/domain/domain";

const servers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

type Run = <A, E>(effect: Effect.Effect<A, E, Client>) => Promise<A>;

const runner = (origin: string, author = "tester"): Run => {
  const layer = Client.layerWith({ url: origin, author });
  return (effect) => Effect.runPromise(Effect.provide(effect, layer));
};

/** A fresh server, and a way to run client effects against it. */
async function boot() {
  const server = await testServer();
  servers.push(server);
  return runner(server.url.origin);
}

const client = Effect.service(Client);
const create = (input: Parameters<Client["Service"]["create"]>[0]) =>
  Effect.flatMap(client, (c) => c.create(input));

const exportNotes = (...args: Parameters<Client["Service"]["exportArchive"]>) =>
  Effect.flatMap(client, (c) => c.exportArchive(...args));

describe("export and import through the archive", () => {
  test("a note, its history and its pin survive a round trip into another server", async () => {
    const source = await boot();
    const a = await source(create({ id: "rt-note-0001", title: "Rules", body: "v1", tags: ["x"] }));
    // By another author, so it is a revision of its own and not folded into the first.
    const agent = runner(servers[0]!.url.origin, "claude-code");
    await agent(Effect.flatMap(client, (c) => c.update(a.id, { body: "v2" })));
    await source(Effect.flatMap(client, (c) => c.pin(a.id)));

    const exported = await source(exportNotes());
    expect(exported.notes).toHaveLength(1);
    const file = JSON.stringify(exported);

    const target = await boot();
    const result = await target(importFile(file));
    expect(result).toMatchObject({ created: 1, skipped: 0, failed: [], pins: { created: 1 } });
    const copy = await target(Effect.flatMap(client, (c) => c.get(a.id)));
    expect([copy.title, copy.body, copy.tags]).toEqual(["Rules", "v2", ["x"]]);
    expect(copy.author).toBe(a.author);
    const history = await target(Effect.flatMap(client, (c) => c.revisions(a.id)));
    expect(history.map((r: Revision) => [r.author, r.added, r.removed])).toEqual([
      ["claude-code", 1, 1],
      ["tester", 1, 0],
    ]);
    expect(await target(Effect.flatMap(client, (c) => c.pins()))).toHaveLength(1);
  });

  test("importing the same file twice skips what exists", async () => {
    const run = await boot();
    await run(create({ body: "once" }));
    const file = JSON.stringify(await run(exportNotes()));
    const result = await run(importFile(file));
    expect(result).toMatchObject({ created: 0, skipped: 1, failed: [] });
    expect(await run(Effect.flatMap(client, (c) => c.list()))).toHaveLength(1);
  });

  test("history can be left out, and the filters pick the notes", async () => {
    const run = await boot();
    await run(create({ body: "n0", tags: ["a"] }));
    await run(create({ body: "n1" }));
    const archive = await run(exportNotes({ tag: ["a"] }, false));
    expect([archive.notes.length, archive.version]).toEqual([1, ARCHIVE_VERSION]);
    expect(archive.notes[0]).not.toHaveProperty("revisions");
  });

  test("a file that is not JSON, or not an archive, is a 400 with a sentence", async () => {
    const run = await boot();
    expect(await run(Effect.flip(importFile("{nope")))).toMatchObject({ status: 400 });
    expect(await run(Effect.flip(importFile('{"hello":1}')))).toMatchObject({
      status: 400,
      code: "invalidImport",
    });
  });

  test("an archive from a newer version is refused by the server, naming what it reads", async () => {
    const run = await boot();
    const file = JSON.stringify({
      format: "pad-export",
      version: ARCHIVE_VERSION + 1,
      notes: [],
    });
    const error = await run(Effect.flip(importFile(file)));
    expect([error.status, error.code]).toEqual([422, "unsupportedFormat"]);
    expect(error.message).toContain(`up to version ${ARCHIVE_VERSION}`);
  });

  test("a note the server rejects fails alone and is reported", async () => {
    const run = await boot();
    const result = await run(
      importFile(JSON.stringify([{ body: "ok" }, { id: "x", body: "bad" }, { body: "fine" }])),
    );
    expect(result.created).toBe(2);
    expect(result.failed).toMatchObject([{ item: "note 2" }]);
  });
});

describe("an archive with its files", () => {
  const bucketed = async (options: Parameters<typeof testServer>[0] = {}) => {
    const memory = memoryBucket();
    const server = await testServer({ bucket: memory.bucket, ...options });
    servers.push(server);
    return { run: runner(server.url.origin), ...memory };
  };
  const bytes = (text: string) => new TextEncoder().encode(text);
  const upload = (id: string, name: string, text: string) =>
    Effect.flatMap(client, (c) => c.uploadFile(id, name, bytes(text)));
  /** The tar of everything, and the names it leaves out. */
  const packed = Effect.gen(function* () {
    const parts: Blob[] = [];
    const archive = yield* (yield* Client).exportArchive();
    const leftOut = yield* exportWithFiles(archive, async (piece) => void parts.push(piece));
    return { tar: new Blob(parts), leftOut };
  });
  const seeded = async () => {
    const from = await bucketed();
    await from.run(upload("file-0001", "Relatório.txt", "one"));
    await from.run(upload("file-0002", "b.csv", "two"));
    await from.run(create({ id: "note-0001", body: "[R](/api/files/file-0001)" }));
    return from;
  };

  test("moves to a server that has none of it, and again changes nothing", async () => {
    const { tar, leftOut } = await (await seeded()).run(packed);
    expect(leftOut).toEqual([]);
    const into = await bucketed();
    const first = await into.run(importFile(tar));
    expect(first).toMatchObject({ created: 1, files: { created: 2, skipped: 0 }, failed: [] });
    const { files } = await into.run(Effect.flatMap(client, (c) => c.files()));
    expect(files.map((f) => f.name).toSorted()).toEqual(["Relatório.txt", "b.csv"]);
    const read = await into.run(Effect.flatMap(client, (c) => c.readFile("file-0001")));
    expect(new TextDecoder().decode(read)).toBe("one");
    const again = await into.run(importFile(tar));
    expect(again).toMatchObject({ created: 0, files: { created: 0, skipped: 2 }, failed: [] });
  });

  test("a file the server lost is left out of the export, which goes on, and named by the import", async () => {
    const from = await seeded();
    for (const key of from.objects.keys()) if (key.endsWith("0002")) from.objects.delete(key);
    const { tar, leftOut } = await from.run(packed);
    expect(leftOut).toEqual(["b.csv"]);
    const result = await (await bucketed()).run(importFile(tar));
    expect(result).toMatchObject({ created: 1, files: { created: 1 } });
    expect(result.failed).toMatchObject([{ part: "file", id: "file-0002", error: "fileNotFound" }]);
  });

  test("a file the server refuses is told once, with its reason, and the notes import", async () => {
    const { tar } = await (await seeded()).run(packed);
    const small = await bucketed({ fileLimits: { maxBytes: 10, quotaBytes: 4 } });
    const result = await small.run(importFile(tar));
    expect(result).toMatchObject({ created: 1, files: { created: 1 } });
    expect(result.failed).toMatchObject([{ part: "file", error: "fileQuotaReached" }]);
    const none = await boot();
    const off = await none(importFile(tar));
    expect(off.created).toBe(1);
    expect(off.failed.map((f) => f.error)).toEqual(["filesDisabled", "filesDisabled"]);
  });

  test("a damaged tar, or another program's, is refused before anything is sent", async () => {
    const { tar } = await (await seeded()).run(packed);
    const into = await bucketed();
    const said = (file: Blob) =>
      into.run(Effect.map(Effect.flip(importFile(file)), (e) => e.message));
    expect(await said(tar.slice(0, tar.size - 1500))).toContain("damaged or incomplete");
    const other = new Uint8Array(await tar.slice(tar.size - 1024).arrayBuffer());
    other.set(bytes("ustar"), 257);
    expect(await said(new Blob([other]))).toContain("damaged");
    const gzipped = new Blob([Bun.gzipSync(await tar.arrayBuffer())]);
    expect(await said(gzipped.slice(0, gzipped.size - 12))).toContain("damaged or incomplete");
    expect(into.objects.size).toBe(0);
  });

  test("a gzipped archive, as a backup is downloaded, imports with its files or without", async () => {
    const { tar } = await (await seeded()).run(packed);
    const into = await bucketed();
    const gzipped = new Blob([Bun.gzipSync(await tar.arrayBuffer())]);
    expect(await into.run(importFile(gzipped))).toMatchObject({
      created: 1,
      files: { created: 2 },
    });
    const backup = Bun.gzipSync(JSON.stringify([{ title: "From a backup" }]));
    expect(await into.run(importFile(new Blob([backup])))).toMatchObject({ created: 1 });
  });

  /** A way to the server that `cut` breaks after so many bytes sent, `times` times, or stays silent. */
  const through = async (server: TestServer) => {
    const line = { left: Infinity, times: 0, silent: false };
    const open = new Set<Socket>();
    const proxy = createServer((from) => {
      const to = connect(Number(server.url.port), server.url.hostname);
      const end = () => {
        from.destroy();
        to.destroy();
      };
      open.add(from);
      for (const side of [from, to]) side.on("error", end).on("close", end);
      let passed = 0;
      from.on("data", (data: Buffer) => {
        passed += data.length;
        if (line.times > 0 && passed > line.left) {
          line.times--;
          end();
        } else to.write(data);
      });
      to.on("data", (data: Buffer) => {
        if (!line.silent) from.write(data);
        else if (data.length > 200) from.write(data.subarray(0, data.length - 100));
      });
    });
    await new Promise<void>((ready) => {
      proxy.listen(0, "127.0.0.1", ready);
    });
    servers.push({
      stop: async () => {
        for (const socket of open) socket.destroy();
        proxy.close();
      },
    } as TestServer);
    const { port } = proxy.address() as { port: number };
    const origin = `http://127.0.0.1:${port}`;
    // The port may have been another server's earlier in the run.
    answersFor(origin, server);
    return { line, origin };
  };
  const LARGE = new Uint8Array(2.5 * 1024 ** 2).map((_, i) => (i * 7 + (i >> 11)) % 251);
  const large = async () => {
    const from = await bucketed();
    await from.run(Effect.flatMap(client, (c) => c.uploadFile("file-0001", "a.txt", LARGE)));
    const { tar } = await from.run(packed);
    return { tar, server: servers.at(-1)! };
  };
  const waiting = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, TransferWaits, [1, 1]);

  test("an import whose connection is cut in the middle goes on by itself", async () => {
    const { tar } = await large();
    const into = await bucketed();
    const { line, origin } = await through(servers.at(-1)!);
    Object.assign(line, { left: 500_000, times: 2 });
    const result = await runner(origin)(waiting(importFile(tar)));
    expect([line.times, result.files]).toEqual([0, { created: 1, skipped: 0 }]);
    const read = await into.run(Effect.flatMap(client, (c) => c.readFile("file-0001")));
    expect(Buffer.compare(read, LARGE)).toBe(0);
  });

  test("a connection that doesn't come back says how far it got, not to start the server", async () => {
    const { tar } = await large();
    const into = await bucketed();
    const { line, origin } = await through(servers.at(-1)!);
    Object.assign(line, { left: 500_000, times: 99 });
    const error = await runner(origin)(waiting(Effect.flip(importFile(tar))));
    expect(error).toMatchObject({
      status: 0,
      message: "Connection lost: 0 of 1 file sent. Run it again to go on from there.",
    });
    expect(await into.run(importFile(tar))).toMatchObject({ files: { created: 1 }, failed: [] });
  });

  test("a download that stops half way is given up and asked for again", async () => {
    const { server } = await large();
    const { line, origin } = await through(server);
    const layer = Client.layerWith({ url: origin, author: "tester", timeout: "300 millis" });
    const archive = await runner(origin)(exportNotes());
    line.silent = true;
    let kept = 0;
    const exporting = exportWithFiles(archive, async (piece) => void (kept += piece.size));
    const error = await Effect.runPromise(Effect.provide(waiting(Effect.flip(exporting)), layer));
    expect(error.message).toBe(
      "Connection lost: 0 of 1 file read, and nothing saved. Run it again.",
    );
    line.silent = false;
    await Effect.runPromise(
      Effect.provide(waiting(exportWithFiles(archive, async (p) => void (kept += p.size))), layer),
    );
    expect(kept).toBeGreaterThan(LARGE.length);
  });
});
