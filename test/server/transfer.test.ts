import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";

import { ROOT, type TestServer, testServer } from "@test/support";

import { ARCHIVE_VERSION } from "@/modules/data/domain/archive";
import { MAX_PINS } from "@/modules/notes/domain/pins";
import type { FullRevision, Note, Revision } from "@/shared/domain/domain";

const servers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

/** A server on a fresh database, and a way to call it. */
async function boot(options: { token?: string; maxImportBytes?: number } = {}) {
  const server = await testServer(options);
  servers.push(server);
  const call = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const init: RequestInit = { method, headers: { ...headers } };
    if (typeof body === "string") init.body = body;
    else if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers = { ...headers, "content-type": "application/json" };
    }
    const res = await fetch(new URL(path, server.url), init);
    const text = await res.text();
    let data: any = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {}
    return { status: res.status, headers: res.headers, data };
  };
  return { call, server };
}

const fixture = (name: string) => Bun.file(join(ROOT, "test/fixtures", name)).text();

/** A note with a history of three revisions by two authors, a view and a pin. */
async function seed(call: Awaited<ReturnType<typeof boot>>["call"]) {
  const a = (
    await call(
      "POST",
      "/api/notes",
      { id: "seed-note-0001", body: "# Plan\n- [ ] one", tags: ["plan"] },
      { "x-pad-author": "human" },
    )
  ).data as Note;
  await call(
    "PATCH",
    `/api/notes/${a.id}`,
    { body: "# Plan\n- [ ] one\n- [ ] two" },
    { "x-pad-author": "claude-code" },
  );
  await call(
    "PATCH",
    `/api/notes/${a.id}`,
    { body: "# Plan\n- [x] one\n- [ ] two" },
    { "x-pad-author": "human" },
  );
  const b = (
    await call(
      "POST",
      "/api/notes",
      { id: "seed-note-0002", title: "Rules", body: "Small steps.", tags: ["reference"] },
      { "x-pad-author": "claude-code" },
    )
  ).data as Note;
  await call("POST", "/api/views", { name: "Plans", query: "#plan" });
  await call("PUT", `/api/pins/${b.id}`);
  await call("PUT", `/api/pins/${a.id}`);
  return { a, b };
}

const history = async (call: Awaited<ReturnType<typeof boot>>["call"], id: string) => {
  const revisions = (await call("GET", `/api/notes/${id}/revisions`)).data as Revision[];
  const full = await Promise.all(
    revisions.map(
      async (r) => (await call("GET", `/api/notes/${id}/revisions/${r.id}`)).data as FullRevision,
    ),
  );
  // The database's own ids and note ids are not part of what an archive carries.
  return full.map((revision) => {
    const { id: _, note_id: __, ...rest } = revision;
    return rest;
  });
};

describe("GET /api/export", () => {
  test("writes an archive of every note with its history, views and pins", async () => {
    const { call } = await boot();
    const { a, b } = await seed(call);

    const res = await call("GET", "/api/export");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="pad-export-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(res.data).toMatchObject({ format: "pad-export", version: ARCHIVE_VERSION });
    expect(Date.parse(res.data.exported_at)).not.toBeNaN();
    expect(res.data.source.app_version).toBeString();

    const notes = res.data.notes as (Note & { revisions: unknown[] })[];
    const exported = notes.find((n) => n.id === a.id);
    expect(notes.map((n) => n.id).toSorted()).toEqual([a.id, b.id]);
    // `kind` is retired, but still written, from the tag, for older readers (export-format.md).
    expect(exported).toMatchObject({
      author: "human",
      created_at: a.created_at,
      tags: ["plan"],
      kind: "note",
    });
    expect(exported).not.toHaveProperty("progress");
    expect(exported?.revisions).toEqual(
      (await history(call, a.id)).toReversed().map((r) => ({ ...r, kind: "note" })),
    );
    expect(res.data.views.map((v: { name: string }) => v.name)).toEqual(["Plans"]);
    expect(res.data.pins.map((p: { note_id: string }) => p.note_id)).toEqual([b.id, a.id]);
    expect(res.data).not.toHaveProperty("hook_selections");
  });

  test("history=false leaves the revisions out", async () => {
    const { call } = await boot();
    await seed(call);
    const { data } = await call("GET", "/api/export?history=false");
    expect(data.notes).toHaveLength(2);
    for (const note of data.notes) expect(note).not.toHaveProperty("revisions");
  });

  test("filters pick the notes; views stay out and pins follow the notes", async () => {
    const { call } = await boot();
    const { a } = await seed(call);
    const { data } = await call("GET", "/api/export?tag=plan");
    expect(data.notes.map((n: Note) => n.id)).toEqual([a.id]);
    expect(data.views).toEqual([]);
    expect(data.pins.map((p: { note_id: string }) => p.note_id)).toEqual([a.id]);
  });

  test("reads past one page of notes", async () => {
    const { call } = await boot();
    const batch = Array.from({ length: 501 }, (_, i) => ({
      id: `bulk-note-${String(i).padStart(4, "0")}`,
      body: `n${i}`,
    }));
    await call("POST", "/api/import", batch);
    expect((await call("GET", "/api/export?history=false")).data.notes).toHaveLength(501);
  });

  test("needs the token like every other endpoint", async () => {
    const { call } = await boot({ token: "secret" });
    expect((await call("GET", "/api/export")).status).toBe(401);
    expect(
      (await call("GET", "/api/export", undefined, { authorization: "Bearer secret" })).status,
    ).toBe(200);
  });
});

describe("POST /api/import", () => {
  test("an export imported into another server keeps history, authors, dates, pins and views", async () => {
    const source = await boot();
    const { a, b } = await seed(source.call);
    const archive = (await source.call("GET", "/api/export")).data;

    const target = await boot();
    const result = await target.call("POST", "/api/import", archive);
    expect(result.status).toBe(200);
    expect(result.data).toMatchObject({
      created: 2,
      skipped: 0,
      failed: [],
      views: { created: 1, skipped: 0 },
      pins: { created: 2, skipped: 0 },
    });

    for (const original of [a, b]) {
      const copy = (await target.call("GET", `/api/notes/${original.id}`)).data as Note;
      const now = (await source.call("GET", `/api/notes/${original.id}`)).data as Note;
      expect(copy).toEqual(now);
      expect(await history(target.call, original.id)).toEqual(
        await history(source.call, original.id),
      );
    }
    // A revision's number is the database's own, so it may differ; what changed may not.
    const diff = async (s: typeof source) =>
      (await s.call("GET", `/api/notes/${a.id}/diff`)).data.diff.replace(
        /revision \d+/g,
        "revision",
      );
    expect(await diff(target)).toBe(await diff(source));
    expect((await target.call("GET", "/api/pins")).data.map((n: Note) => n.id)).toEqual([
      b.id,
      a.id,
    ]);
    expect(
      (await target.call("GET", "/api/views")).data.map((v: { name: string }) => v.name),
    ).toEqual(["Plans"]);
  });

  test("imported notes are found by search and appear to a client that was polling", async () => {
    const { call } = await boot();
    const before = await call("GET", "/api/notes");
    const etag = before.headers.get("etag") ?? "";
    await call("POST", "/api/import", [
      { id: "found-note-0001", body: "zebra crossing", updated_at: "2020-01-01T00:00:00.000Z" },
    ]);
    const polled = await call("GET", "/api/notes", undefined, { "if-none-match": etag });
    expect(polled.status).toBe(200);
    expect((await call("GET", "/api/notes?q=zebra")).data.map((n: Note) => n.id)).toEqual([
      "found-note-0001",
    ]);
  });

  test("a reference from before kinds were retired imports tagged, with its history", async () => {
    const { call } = await boot();
    const revision = (body: string, kind: string, updated_at: string) => ({
      title: "Rules",
      body,
      tags: ["seo"],
      kind,
      author: "human",
      updated_at,
    });
    await call("POST", "/api/import", {
      format: "pad-export",
      version: 2,
      exported_at: "2026-08-04T00:00:00.000Z",
      notes: [
        {
          id: "old-reference-01",
          title: "Rules",
          body: "two",
          tags: ["seo"],
          kind: "reference",
          updated_at: "2026-08-03T00:00:00.000Z",
          revisions: [
            revision("one", "note", "2026-08-02T00:00:00.000Z"),
            revision("two", "reference", "2026-08-03T00:00:00.000Z"),
          ],
        },
      ],
      views: [],
      pins: [],
    });
    expect((await call("GET", "/api/notes/old-reference-01")).data.tags).toEqual([
      "seo",
      "reference",
    ]);
    const revisions = (await call("GET", "/api/notes/old-reference-01/revisions")).data;
    expect(revisions.map((r: { tags: string[] }) => r.tags)).toEqual([
      ["seo", "reference"],
      ["seo"],
    ]);
    expect((await call("GET", "/api/notes?q=%23reference")).data).toHaveLength(1);
  });

  test("a version 1 file still imports, keeping each note's author and dates", async () => {
    const { call } = await boot();
    const result = await call("POST", "/api/import", JSON.parse(await fixture("export-v1.json")));
    expect(result.data).toMatchObject({ created: 2, skipped: 0, failed: [] });
    const note = (await call("GET", "/api/notes/legacy-note-0001")).data as Note;
    // Its retired kind reads as the tag.
    expect(note).toMatchObject({
      author: "human",
      tags: ["launch", "checklist", "reference"],
      created_at: "2026-08-01T09:00:00.000Z",
      updated_at: "2026-08-03T18:30:00.000Z",
      progress: { done: 1, total: 2 },
    });
    // No history in the file: the note's history starts at what it is.
    const revisions = (await call("GET", "/api/notes/legacy-note-0002/revisions"))
      .data as Revision[];
    expect(revisions).toMatchObject([
      { author: "claude-code", updated_at: "2026-08-02T10:00:00.000Z" },
    ]);
  });

  test("the version 2 fixture imports whole, ignoring its hook selections and what its version left out of an item", async () => {
    const { call } = await boot();
    const result = await call("POST", "/api/import", JSON.parse(await fixture("export-v2.json")));
    expect(result.data).toMatchObject({
      created: 2,
      skipped: 0,
      failed: [],
      views: { created: 1 },
      pins: { created: 2 },
    });
    // The agent hooks are gone: an archive from when they existed still imports everything else.
    expect(result.data).not.toHaveProperty("hook_selections");
    expect(
      (await history(call, "archive-note-0001")).map((r) => [
        r.author,
        r.body.split("\n").length,
        r.updated_at,
      ]),
    ).toEqual([
      ["human", 3, "2026-09-03T08:00:00.000Z"],
      ["claude-code", 3, "2026-09-02T08:00:00.000Z"],
      ["human", 2, "2026-09-01T08:00:00.000Z"],
    ]);
    expect((await call("GET", "/api/pins")).data.map((n: Note) => n.id)).toEqual([
      "archive-note-0002",
      "archive-note-0001",
    ]);
    expect((await call("GET", "/api/views")).data[0]).toMatchObject({
      id: "archive-view-0001",
      created_at: "2026-09-05T08:00:00.000Z",
    });
  });

  test("a view keeps its layout and options; one a newer server wrote keeps what it can", async () => {
    const from = await boot();
    await from.call("POST", "/api/views", {
      name: "Work",
      query: "#work",
      layout: "table",
      options: { sort: { by: "title", desc: true }, swimlanes: "status:" },
    });
    const archive = (await from.call("GET", "/api/export")).data;
    archive.views.push({
      name: "From later",
      query: "#later",
      layout: "calendar",
      options: { sort: { by: "a:b" }, swimlanes: "x" },
    });
    const to = await boot();
    expect((await to.call("POST", "/api/import", archive)).data.views).toEqual({
      created: 2,
      skipped: 0,
    });
    const views = (await to.call("GET", "/api/views")).data as {
      name: string;
      layout: string | null;
      options: unknown;
    }[];
    expect(views.map(({ name, layout, options }) => ({ name, layout, options }))).toEqual([
      { name: "From later", layout: "calendar", options: { swimlanes: "x" } },
      {
        name: "Work",
        layout: "table",
        options: { sort: { by: "title", desc: true }, swimlanes: "status:" },
      },
    ]);
  });

  test("pages keep their place, whatever order the archive lists them in; a loop fails alone", async () => {
    const { call } = await boot();
    const archive = {
      format: "pad-export",
      version: ARCHIVE_VERSION,
      notes: [
        { id: "child-00001", body: "child", parent_id: "parent-0001" },
        { id: "parent-0001", body: "parent" },
        { id: "loop-a-0001", body: "a", parent_id: "loop-b-0001" },
        { id: "loop-b-0001", body: "b", parent_id: "loop-a-0001" },
      ],
    };
    const result = (await call("POST", "/api/import", archive)).data;
    expect(result).toMatchObject({ created: 4 });
    expect(result.failed).toEqual([
      {
        item: "parent of loop-b-0001",
        message: "That page is under this note already",
        rule: "parentLoop",
        error: "invalidParent",
        part: "parent",
        id: "loop-b-0001",
      },
    ]);
    expect((await call("GET", "/api/notes/child-00001")).data.parent_id).toBe("parent-0001");
    expect((await call("GET", "/api/notes/loop-a-0001")).data.parent_id).toBe("loop-b-0001");

    // And out again: an export carries the place, not the count derived from it.
    const exported = (await call("GET", "/api/export")).data.notes as Record<string, unknown>[];
    const child = exported.find((n) => n["id"] === "child-00001")!;
    expect([child["parent_id"], "subpages" in child]).toEqual(["parent-0001", false]);
  });

  test("an export narrowed to some notes leaves out the pages it doesn't hold, so it imports clean", async () => {
    const from = await boot();
    const page = (await from.call("POST", "/api/notes", { body: "# Project" })).data as Note;
    await from.call("POST", "/api/notes", {
      id: "tagged-0001",
      body: "# Task",
      tags: ["task"],
      parent_id: page.id,
    });

    const narrowed = (await from.call("GET", "/api/export?q=%23task")).data;
    expect(narrowed.notes.map((n: Note) => [n.id, n.parent_id])).toEqual([["tagged-0001", null]]);

    const to = await boot();
    const result = (await to.call("POST", "/api/import", narrowed)).data;
    expect([result.created, result.failed]).toEqual([1, []]);
  });

  test("notes updated at the same moment list the later insert first, page after page", async () => {
    const { call } = await boot();
    const at = "2026-01-01T00:00:00.000Z";
    const notes = ["a", "b", "c", "d"].map((x) => ({
      id: `tied-${x}-0001`,
      body: x,
      updated_at: at,
    }));
    await call("POST", "/api/import", { format: "pad-export", version: ARCHIVE_VERSION, notes });
    const ids = async (query: string) =>
      ((await call("GET", `/api/notes?${query}`)).data as Note[]).map((n) => n.id);
    const all = ["d", "c", "b", "a"].map((x) => `tied-${x}-0001`);
    expect(await ids("")).toEqual(all);
    // Paging through ties must see each note once, which an unordered tie can't promise.
    expect([...(await ids("limit=2")), ...(await ids("limit=2&offset=2"))]).toEqual(all);
  });

  test("importing the same archive twice changes nothing the second time", async () => {
    const { call } = await boot();
    const archive = JSON.parse(await fixture("export-v2.json"));
    await call("POST", "/api/import", archive);
    const before = await call("GET", "/api/export");
    const again = await call("POST", "/api/import", archive);
    expect(again.data).toMatchObject({
      created: 0,
      skipped: 2,
      failed: [],
      views: { created: 0, skipped: 1 },
      pins: { created: 0, skipped: 2 },
    });
    const after = await call("GET", "/api/export");
    expect({ ...after.data, exported_at: 0 }).toEqual({ ...before.data, exported_at: 0 });
  });

  test("two imports of the same archive at once leave every note written exactly once", async () => {
    const { call } = await boot();
    const archive = JSON.parse(await fixture("export-v2.json"));
    const [one, two] = await Promise.all([
      call("POST", "/api/import", archive),
      call("POST", "/api/import", archive),
    ]);
    expect([one.status, two.status]).toEqual([200, 200]);
    // Each note, view and pin has one winner; the other import finds it taken.
    const created = (part: (r: typeof one.data) => { created: number }) =>
      part(one.data).created + part(two.data).created;
    expect(created((r) => r)).toBe(2);
    expect(created((r) => r.views)).toBe(1);
    expect(created((r) => r.pins)).toBe(2);
    expect([one.data.failed, two.data.failed]).toEqual([[], []]);
    expect((await history(call, "archive-note-0001")).length).toBe(3);
  });

  test("a client that was polling sees a note whose archive lists no activity", async () => {
    const { call } = await boot();
    const etag = (await call("GET", "/api/notes")).headers.get("etag") ?? "";
    const archive = { format: "pad-export", version: ARCHIVE_VERSION, activity: [] };
    await call("POST", "/api/import", {
      ...archive,
      notes: [{ id: "quiet-note-0001", body: "here" }],
    });
    const polled = await call("GET", "/api/notes", undefined, { "if-none-match": etag });
    expect(polled.status).toBe(200);
  });

  test("a note in the trash listed as pinned twice is pinned once", async () => {
    const { call } = await boot();
    const pin = { note_id: "trash-note-0001", pinned_at: "2026-01-01T00:00:00.000Z" };
    const imported = await call("POST", "/api/import", {
      format: "pad-export",
      version: ARCHIVE_VERSION,
      notes: [{ id: pin.note_id, body: "gone", deleted_at: new Date().toISOString() }],
      pins: [pin, pin],
    });
    expect(imported.data).toMatchObject({ created: 1, pins: { created: 1, skipped: 1 } });
    await call("POST", `/api/notes/${pin.note_id}/restore`);
    expect((await call("GET", "/api/pins")).data.map((n: Note) => n.id)).toEqual([pin.note_id]);
  });

  test("dates in any form or time zone order notes, and the trash, by when they were", async () => {
    const { call } = await boot();
    const yesterday = new Date(Date.now() - 86_400_000);
    await call("POST", "/api/import", [
      { id: "date-note-0001", body: "earlier", updated_at: "2026-12-10T08:00:00+09:00" },
      { id: "date-note-0002", body: "later", updated_at: "2026-12-10T01:00:00Z" },
      // Such as "23 Dec 2026 …", which as text comes before every date of the server's.
      { id: "date-note-0003", body: "binned", deleted_at: yesterday.toUTCString().slice(5) },
    ]);
    const listed = (await call("GET", "/api/notes")).data as Note[];
    expect(listed.map((n) => [n.id, n.updated_at])).toEqual([
      ["date-note-0002", "2026-12-10T01:00:00.000Z"],
      ["date-note-0001", "2026-12-09T23:00:00.000Z"],
    ]);
    const [binned] = (await call("GET", "/api/trash")).data.notes;
    expect(binned.deleted_at).toBe(`${yesterday.toISOString().slice(0, 19)}.000Z`);
  });

  test("a note whose history stops short of its text keeps that text when it is edited", async () => {
    const { call } = await boot();
    const id = "short-note-0001";
    const first = { title: "Plan", tags: [], author: "human", updated_at: "2026-01-01T00:00:00Z" };
    await call("POST", "/api/import", {
      format: "pad-export",
      version: ARCHIVE_VERSION,
      notes: [{ id, title: "Plan", body: "by hand", revisions: [{ ...first, body: "first" }] }],
    });
    await call("PATCH", `/api/notes/${id}`, { body: "next" }, { "x-pad-author": "claude" });
    expect((await history(call, id)).map((r) => r.body)).toEqual(["next", "by hand", "first"]);
  });

  test("a note that exists is left as it is, and nothing is pinned for it", async () => {
    const { call } = await boot();
    await call("POST", "/api/notes", { id: "archive-note-0002", body: "mine, edited here" });
    const result = await call("POST", "/api/import", JSON.parse(await fixture("export-v2.json")));
    expect(result.data).toMatchObject({ created: 1, skipped: 1, pins: { created: 1, skipped: 1 } });
    expect((await call("GET", "/api/notes/archive-note-0002")).data.body).toBe("mine, edited here");
    expect((await call("GET", "/api/pins")).data.map((n: Note) => n.id)).toEqual([
      "archive-note-0001",
    ]);
  });

  test("an archive from a newer version is refused whole, naming the newest this reads", async () => {
    const { call } = await boot();
    const archive = JSON.parse(await fixture("export-v2.json"));
    const res = await call("POST", "/api/import", { ...archive, version: ARCHIVE_VERSION + 1 });
    expect(res.status).toBe(422);
    expect(res.data.error).toBe("unsupportedFormat");
    expect(res.data.message).toContain(`up to version ${ARCHIVE_VERSION}`);
    expect((await call("GET", "/api/notes")).data).toEqual([]);
  });

  test.each([
    ["JSON that is not an archive", { hello: "world" }],
    ["a string", "just text"],
  ])("refuses %s as invalidImport", async (_, body) => {
    const { call } = await boot();
    const res = await call(
      "POST",
      "/api/import",
      typeof body === "string" ? JSON.stringify(body) : body,
      typeof body === "string" ? { "content-type": "application/json" } : {},
    );
    expect([res.status, res.data.error]).toEqual([400, "invalidImport"]);
  });

  test("text that is not JSON is invalidJson", async () => {
    const { call } = await boot();
    const res = await call("POST", "/api/import", "{nope", { "content-type": "application/json" });
    expect([res.status, res.data.error]).toEqual([400, "invalidJson"]);
  });

  test("a bad note fails alone, named by its position, and the rest import", async () => {
    const { call } = await boot();
    const res = await call("POST", "/api/import", [
      { id: "fine-note-0001", body: "ok" },
      { id: "x", body: "bad id" },
      { id: "fine-note-0003", body: "also ok" },
    ]);
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ created: 2, skipped: 0 });
    expect(res.data.failed).toMatchObject([
      { item: "note 2", message: expect.stringContaining("id must be") },
    ]);
  });

  test("a note with a revision that has no real date fails alone", async () => {
    const { call } = await boot();
    const res = await call("POST", "/api/import", [
      {
        id: "dated-note-0001",
        body: "x",
        revisions: [
          { title: "t", body: "x", tags: [], kind: "note", author: "a", updated_at: "nope" },
        ],
      },
    ]);
    expect(res.data.failed).toMatchObject([{ item: "note 1" }]);
  });

  test("pins past the limit are reported, not fatal", async () => {
    const { call } = await boot();
    const notes = Array.from({ length: MAX_PINS + 1 }, (_, i) => ({
      id: `pinned-note-${i}000`,
      body: `n${i}`,
    }));
    const res = await call("POST", "/api/import", {
      format: "pad-export",
      version: ARCHIVE_VERSION,
      notes,
      pins: notes.map((n) => ({ note_id: n.id })),
    });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ created: MAX_PINS + 1, pins: { created: MAX_PINS } });
    expect(res.data.failed).toMatchObject([
      { item: `pin pinned-note-${MAX_PINS}000`, message: expect.stringContaining("pinned") },
    ]);
  });

  test("each failure also says its code, and which part and item it was", async () => {
    const { call } = await boot();
    const notes = Array.from({ length: MAX_PINS + 1 }, (_, i) => ({
      id: `coded-note-${i}000`,
      body: `n${i}`,
    }));
    const res = await call("POST", "/api/import", {
      format: "pad-export",
      version: ARCHIVE_VERSION,
      notes: [...notes, { id: "x", body: "bad id" }],
      views: "none",
      pins: [...notes.map((n) => ({ note_id: n.id })), { note_id: "missing-note-0001" }],
    });
    expect(res.data.failed).toEqual([
      {
        item: `note ${MAX_PINS + 2}`,
        message: expect.stringContaining("id must be"),
        rule: "id",
        error: "invalidImport",
        part: "note",
        position: MAX_PINS + 2,
      },
      {
        item: "view",
        message: "views must be a list",
        rule: "viewList",
        error: "invalidImport",
        part: "view",
      },
      {
        item: `pin coded-note-${MAX_PINS}000`,
        message: `At most ${MAX_PINS} notes can be pinned`,
        rule: "pinsFull",
        error: "pinLimit",
        part: "pin",
        id: `coded-note-${MAX_PINS}000`,
      },
      {
        item: "pin missing-note-0001",
        message: "No note with this id",
        rule: "noteMissing",
        error: "noteNotFound",
        part: "pin",
        id: "missing-note-0001",
      },
    ]);
  });

  test("a wrong field is the one named, in every part", async () => {
    const { call } = await boot();
    const entry = { created_at: "2026-01-01", author: "a", action: "note.import", target: "t" };
    const res = await call("POST", "/api/import", {
      format: "pad-export",
      version: ARCHIVE_VERSION,
      notes: [
        { body: "x", parent_id: 1 },
        { body: "x", deleted_at: "nope" },
      ],
      views: [
        { name: "a", query: "b", id: 1 },
        { name: "a", query: "b", layout: 1 },
        { name: "a", query: "b", options: 1 },
        { name: "a", query: "b", deleted_at: "nope" },
        { name: "", query: "b" },
      ],
      pins: [{ note_id: "n", pinned_at: "nope" }, { note_id: 1 }],
      activity: [
        { ...entry, action: "nope" },
        { ...entry, target: 1 },
        { ...entry, detail: 1 },
        { ...entry, reviewed_at: "nope" },
      ],
    });
    expect(res.data.failed.map((f: { message: string }) => f.message)).toEqual([
      "parent_id must be a note's id or null",
      "deleted_at must be a date or null",
      "id must be a string",
      "layout must be a string or null",
      "options must be an object",
      "deleted_at must be a date or null",
      "name and query must be non-empty strings",
      "pinned_at must be a date",
      "note_id must be a string",
      "action must be a known activity action",
      "target must be a string",
      "detail must be null or a {revision_index, previous_parent_id, previous, via} object",
      "reviewed_at must be a date or null",
    ]);
  });

  test("a refusal beyond its code names the rule and what the sentence says", async () => {
    const { call } = await boot();
    const newer = await call("POST", "/api/import", {
      format: "pad-export",
      version: ARCHIVE_VERSION + 1,
      notes: [],
    });
    expect(newer.data).toMatchObject({
      rule: "newerVersion",
      params: [`${ARCHIVE_VERSION + 1}`, `${ARCHIVE_VERSION}`],
    });
    const note = (await call("POST", "/api/notes", { body: "x" })).data as Note;
    const under = await call("PATCH", `/api/notes/${note.id}`, { parent_id: note.id });
    expect(under.data).toMatchObject({ error: "invalidParent", rule: "parentSelf" });
  });

  test("a body over the operator's limit is payloadTooLarge, and nothing is imported", async () => {
    const { call } = await boot({ maxImportBytes: 200 });
    const res = await call("POST", "/api/import", [
      { id: "large-note-0001", body: "x".repeat(500) },
    ]);
    expect([res.status, res.data.error]).toEqual([413, "payloadTooLarge"]);
    expect(res.data.message).toContain("200");
    expect((await call("GET", "/api/notes")).data).toEqual([]);
  });

  test("needs the token", async () => {
    const { call } = await boot({ token: "secret" });
    expect((await call("POST", "/api/import", [{ body: "x" }])).status).toBe(401);
  });

  test("an import writes as the author it names, or as the sender when it names none", async () => {
    const { call } = await boot();
    await call(
      "POST",
      "/api/import",
      [
        { id: "named-note-0001", body: "a", author: "someone-else" },
        { id: "plain-note-0001", body: "b" },
      ],
      { "x-pad-author": "importer" },
    );
    expect((await call("GET", "/api/notes/named-note-0001")).data.author).toBe("someone-else");
    expect((await call("GET", "/api/notes/plain-note-0001")).data.author).toBe("importer");
  });
});

describe("GET /api/import", () => {
  test("tells a client the formats it reads and the most it may send", async () => {
    const { call } = await boot({ maxImportBytes: 1234 });
    expect((await call("GET", "/api/import")).data).toEqual({
      formats: [1, ARCHIVE_VERSION],
      max_bytes: 1234,
    });
  });
});

describe("the contract", () => {
  test("OpenAPI documents the archive, both endpoints and the new errors; llms.txt points agents to them", async () => {
    const { call } = await boot();
    const spec = (await call("GET", "/openapi.json")).data;
    expect(Object.keys(spec.paths["/api/export"])).toEqual(["get"]);
    expect(Object.keys(spec.paths["/api/import"]).toSorted()).toEqual(["get", "post"]);
    expect(spec.paths["/api/export"].get.parameters.map((p: { name: string }) => p.name)).toEqual(
      expect.arrayContaining(["q", "author", "tag", "history"]),
    );
    expect(spec.components.schemas.ExportArchive.properties.version.const).toBe(ARCHIVE_VERSION);
    expect(spec.components.schemas.ImportResult).toBeDefined();
    expect(spec.components.schemas.Error.properties.error.enum).toEqual(
      expect.arrayContaining(["payloadTooLarge", "unsupportedFormat", "invalidImport"]),
    );
    // Import takes the author an archive names, so it can attribute a note to anyone.
    expect(spec.paths["/api/import"].post.description).toContain("any author");
    const llms = (await call("GET", "/llms.txt")).data as string;
    expect(llms).toContain("/api/export");
    expect(llms).toContain("/api/import");
  });
});
