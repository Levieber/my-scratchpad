import { afterEach, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";

import { Client } from "@/client/client";
import { importFile } from "@/client/transfer";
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
