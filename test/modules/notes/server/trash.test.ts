// The trash: a delete moves a note or a view there for 30 days, from which
// it is restored or deleted for good.
import { afterEach, describe, expect, test } from "bun:test";

import { memoryBucket, ownerStore, type TestServer, testServer, testStore } from "@test/support";
import * as Effect from "effect/Effect";

import { Store } from "@/app/storage/store";
import type { ExportArchive } from "@/modules/data/domain/archive";
import { PREFIX, takeBackup } from "@/modules/data/server/backups";
import type { Trash } from "@/modules/notes/domain/trash";
import type { Note, View } from "@/shared/domain/domain";
import { LINK_HEADER } from "@/shared/domain/pages";

const DAY = 24 * 60 * 60 * 1000;

const servers: TestServer[] = [];
let store: Awaited<ReturnType<typeof testStore>> | undefined;

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
  await store?.dispose();
  store = undefined;
});

async function boot(options: Parameters<typeof testServer>[0] = {}) {
  const server = await testServer(options);
  servers.push(server);
  const call = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const res = await fetch(new URL(path, server.url), {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, data: text ? JSON.parse(text) : null };
  };
  const note = async (input: Record<string, unknown>) =>
    (await call("POST", "/api/notes", input)).data as Note;
  const trash = async () => (await call("GET", "/api/trash")).data as Trash;
  return { server, call, note, trash };
}

describe("deleting a note", () => {
  test("moves it to the trash for 30 days, out of every list, search, tag and backlink", async () => {
    const { call, note, trash } = await boot();
    const gone = await note({ body: "# Gone\nsearchable", tags: ["solo"] });
    const linking = await note({ body: "see [[Gone]]" });
    expect((await call("DELETE", `/api/notes/${gone.id}`)).status).toBe(204);

    expect((await call("GET", `/api/notes/${gone.id}`)).data.error).toBe("noteNotFound");
    expect((await call("GET", "/api/notes")).data.map((n: Note) => n.id)).toEqual([linking.id]);
    expect((await call("GET", "/api/notes?q=searchable")).data).toEqual([]);
    expect((await call("GET", "/api/tags")).data).toEqual([]);
    expect((await call("GET", `/api/notes/${gone.id}/backlinks`)).status).toBe(404);
    expect((await call("PATCH", `/api/notes/${gone.id}`, { body: "x" })).status).toBe(404);
    // Deleting it again is deleting nothing: it is already in the trash.
    expect((await call("DELETE", `/api/notes/${gone.id}`)).status).toBe(404);

    const { days, notes, views } = await trash();
    expect(days).toBe(30);
    expect(views).toEqual([]);
    expect(notes).toEqual([
      {
        id: gone.id,
        title: "Gone",
        tags: ["solo"],
        updated_at: gone.updated_at,
        deleted_at: expect.any(String),
        purge_at: expect.any(String),
      },
    ]);
    expect(Date.parse(notes[0]!.purge_at) - Date.parse(notes[0]!.deleted_at)).toBe(30 * DAY);
  });

  test("restoring brings it back as it was: history, pin and the page it was under", async () => {
    const { call, note, trash } = await boot();
    const page = await note({ title: "Project" });
    const child = await note({ body: "# Task\none", parent_id: page.id });
    await call("PATCH", `/api/notes/${child.id}`, { body: "# Task\ntwo" });
    await call("PUT", `/api/pins/${child.id}`);
    const history = (await call("GET", `/api/notes/${child.id}/revisions`)).data;

    await call("DELETE", `/api/notes/${child.id}`);
    expect((await call("GET", "/api/pins")).data).toEqual([]);
    expect((await call("GET", `/api/notes/${page.id}`)).data.subpages).toBe(0);

    const restored = await call("POST", `/api/notes/${child.id}/restore`);
    expect(restored.status).toBe(200);
    expect(restored.data).toMatchObject({ id: child.id, body: "# Task\ntwo", parent_id: page.id });
    expect(restored.headers.get("etag")).toStartWith(`"${restored.data.updated_at}~`);
    expect((await call("GET", `/api/notes/${child.id}/revisions`)).data).toEqual(history);
    expect((await call("GET", "/api/pins")).data.map((n: Note) => n.id)).toEqual([child.id]);
    expect((await trash()).notes).toEqual([]);
    // Only what is in the trash can be restored.
    expect((await call("POST", `/api/notes/${child.id}/restore`)).status).toBe(404);
  });

  test("what was under a deleted page is at the top until the page is restored", async () => {
    const { call, note } = await boot();
    const page = await note({ title: "Project" });
    const child = await note({ title: "Task", parent_id: page.id });
    await call("DELETE", `/api/notes/${page.id}`);

    const top = (await call("GET", "/api/notes?parent=none")).data.map((n: Note) => n.id);
    expect(top).toEqual([child.id]);
    expect((await call("GET", `/api/notes/${child.id}`)).data.parent_id).toBeNull();
    // An edit meanwhile doesn't cut it loose from the page.
    await call("PATCH", `/api/notes/${child.id}`, { body: "edited" });
    // A page in the trash can't take new notes.
    const under = await call("POST", "/api/notes", { body: "x", parent_id: page.id });
    expect(under.data.error).toBe("invalidParent");

    await call("POST", `/api/notes/${page.id}/restore`);
    expect((await call("GET", `/api/notes/${child.id}`)).data.parent_id).toBe(page.id);
    expect((await call("GET", `/api/notes/${page.id}`)).data.subpages).toBe(1);
  });

  test("revokes its link, which a restore doesn't bring back", async () => {
    const { call, note } = await boot();
    const shared = await note({ body: "public" });
    const { token } = (await call("POST", `/api/notes/${shared.id}/share`)).data.share;
    await call("DELETE", `/api/notes/${shared.id}`);
    expect(
      (await call("GET", "/api/shared/note", undefined, { [LINK_HEADER]: token })).status,
    ).toBe(404);
    expect((await call("POST", `/api/notes/${shared.id}/share`)).status).toBe(404);
    await call("POST", `/api/notes/${shared.id}/restore`);
    expect(
      (await call("GET", "/api/shared/note", undefined, { [LINK_HEADER]: token })).status,
    ).toBe(404);
  });

  test("its id stays taken while it is in the trash", async () => {
    const { call, note } = await boot();
    const n = await note({ id: "kept-id-0001", body: "x" });
    await call("DELETE", `/api/notes/${n.id}`);
    expect((await call("POST", "/api/notes", { id: n.id, body: "y" })).data.error).toBe(
      "noteExists",
    );
  });
});

describe("deleting for good", () => {
  test("only from the trash, with its history; what was under it stays at the top", async () => {
    const { call, note, trash } = await boot();
    const page = await note({ title: "Project" });
    const child = await note({ title: "Task", parent_id: page.id });
    expect((await call("DELETE", `/api/trash/notes/${page.id}`)).status).toBe(404);
    await call("DELETE", `/api/notes/${page.id}`);
    expect((await call("DELETE", `/api/trash/notes/${page.id}`)).status).toBe(204);
    expect((await trash()).notes).toEqual([]);
    expect((await call("POST", `/api/notes/${page.id}/restore`)).status).toBe(404);
    expect((await call("GET", `/api/notes/${child.id}`)).data.parent_id).toBeNull();
  });

  test("after 30 days in the trash, notes and views go for good", async () => {
    store = await testStore("2027-01-01T00:00:00.000Z");
    const s = store;
    const ids = await s.run(
      Effect.gen(function* () {
        const st = yield* ownerStore;
        const a = yield* st.create({ body: "old" });
        const v = yield* st.createView({ name: "Old", query: "old" });
        yield* st.delete(a.id);
        yield* st.deleteView(v.id);
        return { note: a.id, view: v.id };
      }),
    );
    const sweep = () => s.run(Effect.flatMap(ownerStore, (st) => st.purgeExpired));
    await s.advance(30 * DAY - 1);
    expect(await sweep()).toEqual({ notes: 0, views: 0 });
    await s.advance(1);
    expect(await sweep()).toEqual({ notes: 1, views: 1 });
    const left = await s.run(
      Effect.flatMap(ownerStore, (st) => Effect.all([st.trashedNotes, st.trashedViews])),
    );
    expect(left).toEqual([[], []]);
    const restore = await s.run(
      Effect.flip(Effect.flatMap(ownerStore, (st) => st.restore(ids.note))),
    );
    expect(restore._tag).toBe("NoteNotFound");
  });
});

/** The view an answer of a save holds, as a list has it: without what is wrong with its search. */
const viewOf = ({ data }: { data: View & { problems?: unknown } }) => {
  const { problems: _problems, ...view } = data;
  return view;
};

describe("views in the trash", () => {
  test("a deleted view keeps its name until it is gone for good", async () => {
    const { call, trash } = await boot();
    const v = viewOf(
      await call("POST", "/api/views", { name: "Plans", query: "#plan", layout: "board" }),
    );
    expect((await call("DELETE", `/api/views/${v.id}`)).status).toBe(204);
    expect((await call("GET", "/api/views")).data).toEqual([]);
    expect((await trash()).views).toEqual([
      { ...v, deleted_at: expect.any(String), purge_at: expect.any(String) },
    ]);

    const again = await call("POST", "/api/views", { name: "plans", query: "x" });
    expect([again.status, again.data.error]).toEqual([409, "viewNameInTrash"]);
    expect(again.data.message).toContain("delete it permanently");

    expect((await call("DELETE", `/api/trash/views/${v.id}`)).status).toBe(204);
    expect((await call("POST", "/api/views", { name: "Plans", query: "x" })).status).toBe(201);
  });

  test("restoring puts it back with its id, query and layout", async () => {
    const { call, trash } = await boot();
    const v = viewOf(
      await call("POST", "/api/views", { name: "Plans", query: "#plan", layout: "table" }),
    );
    await call("DELETE", `/api/views/${v.id}`);
    const restored = await call("POST", `/api/views/${v.id}/restore`);
    expect(viewOf(restored)).toEqual(v);
    expect((await call("GET", "/api/views")).data).toEqual([v]);
    expect((await trash()).views).toEqual([]);
    expect((await call("POST", `/api/views/${v.id}/restore`)).status).toBe(404);
  });

  test("a rename keeps the id; a name in use, or in the trash, is refused, never overwritten", async () => {
    const { call } = await boot();
    const a = viewOf(await call("POST", "/api/views", { name: "A", query: "a" }));
    const b = viewOf(await call("POST", "/api/views", { name: "B", query: "b" }));
    const c = viewOf(await call("POST", "/api/views", { name: "C", query: "c" }));
    await call("DELETE", `/api/views/${c.id}`);

    const renamed = await call("PATCH", `/api/views/${a.id}`, { name: "Alpha" });
    expect(viewOf(renamed)).toEqual({ ...a, name: "Alpha" });
    const onB = await call("PATCH", `/api/views/${a.id}`, { name: "b" });
    expect([onB.status, onB.data.error]).toEqual([409, "viewExists"]);
    const onC = await call("PATCH", `/api/views/${a.id}`, { name: "C" });
    expect([onC.status, onC.data.error]).toEqual([409, "viewNameInTrash"]);
    const create = await call("POST", "/api/views", { name: "Alpha", query: "other" });
    expect([create.status, create.data.error]).toEqual([409, "viewExists"]);
    expect((await call("GET", "/api/views")).data).toEqual([{ ...a, name: "Alpha" }, b]);
    // A view in the trash can't be edited: restore it first.
    expect((await call("PATCH", `/api/views/${c.id}`, { query: "x" })).status).toBe(404);
  });
});

describe("the trash in the export", () => {
  async function seeded() {
    const app = await boot();
    const { call, note } = app;
    const page = await note({ title: "Project" });
    const child = await note({ body: "# Task\none", parent_id: page.id });
    const kept = await note({ body: "kept" });
    await call("PUT", `/api/pins/${child.id}`);
    const view = viewOf(await call("POST", "/api/views", { name: "Old", query: "old" }));
    await call("POST", "/api/views", { name: "Live", query: "live" });
    await call("DELETE", `/api/notes/${page.id}`);
    await call("DELETE", `/api/notes/${child.id}`);
    await call("DELETE", `/api/views/${view.id}`);
    return { ...app, page, child, kept, view };
  }

  test("is left out unless asked for", async () => {
    const { call, kept } = await seeded();
    const archive = (await call("GET", "/api/export")).data as ExportArchive;
    expect(archive.notes.map((n) => n.id)).toEqual([kept.id]);
    expect(archive.views.map((v) => v.name)).toEqual(["Live"]);
    expect(archive.pins).toEqual([]);
    expect(JSON.stringify(archive)).not.toContain("deleted_at");
  });

  test("with deleted=true, carries when each went there; an import puts them back in the trash", async () => {
    const { call, page, child, kept, view } = await seeded();
    const archive = (await call("GET", "/api/export?deleted=true")).data as ExportArchive;
    const byId = new Map(archive.notes.map((n) => [n.id, n]));
    expect(byId.get(kept.id)?.deleted_at).toBeUndefined();
    expect(byId.get(page.id)?.deleted_at).toEqual(expect.any(String));
    // Under its page as stored, so the restore puts it back there.
    // Read field by field: bun's toMatchObject writes its matchers into what it checked, and this
    // archive is imported below.
    expect(byId.get(child.id)?.parent_id).toBe(page.id);
    expect(typeof byId.get(child.id)?.deleted_at).toBe("string");
    expect(typeof archive.views.find((v) => v.id === view.id)?.deleted_at).toBe("string");
    expect(archive.pins.map((p) => p.note_id)).toEqual([child.id]);
    expect((await call("GET", "/api/export?deleted=maybe")).data.error).toBe("invalidParam");

    const target = await boot();
    const result = (await target.call("POST", "/api/import", archive)).data;
    expect(result).toMatchObject({ created: 3, failed: [] });
    expect((await target.call("GET", "/api/notes")).data.map((n: Note) => n.id)).toEqual([kept.id]);
    const inTrash = await target.trash();
    expect(inTrash.notes.map((n) => n.id).toSorted()).toEqual([page.id, child.id].toSorted());
    expect(inTrash.views.map((v) => v.name)).toEqual(["Old"]);
    const back = (await target.call("GET", "/api/export?deleted=true")).data as ExportArchive;
    // By id: notes made in one millisecond tie on updated_at, and an import inserts them anew.
    const byIds = (notes: ExportArchive["notes"]) =>
      notes.toSorted((a, b) => a.id.localeCompare(b.id));
    expect(byIds(back.notes)).toEqual(byIds(archive.notes));
    expect(back.views).toEqual(archive.views);
    expect(back.pins).toEqual(archive.pins);

    // Restored there, the child is under its page and pinned again.
    await target.call("POST", `/api/notes/${page.id}/restore`);
    await target.call("POST", `/api/notes/${child.id}/restore`);
    expect((await target.call("GET", `/api/notes/${child.id}`)).data.parent_id).toBe(page.id);
    expect((await target.call("GET", "/api/pins")).data.map((n: Note) => n.id)).toEqual([child.id]);
  });

  test("a backup holds the trash with its deletion dates", async () => {
    const { bucket, objects } = memoryBucket();
    const { call, note, server } = await boot({ bucket });
    const n = await note({ body: "deleted" });
    await call("DELETE", `/api/notes/${n.id}`);
    const [backup] = await server.run(Effect.flatMap(Store, (s) => takeBackup(s, bucket)));
    const data = objects.get(PREFIX + backup!.name)!;
    const archive = JSON.parse(
      new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(data))),
    ) as ExportArchive;
    expect(archive.notes).toEqual([
      expect.objectContaining({ id: n.id, deleted_at: expect.any(String) }),
    ]);
  });
});

describe("the trash endpoint", () => {
  test("answers 304 while nothing was written, like the other polled lists", async () => {
    const { call } = await boot();
    const first = await call("GET", "/api/trash");
    const etag = first.headers.get("etag")!;
    const res = await fetch(new URL("/api/trash", servers[0]!.url), {
      headers: { "if-none-match": etag },
    });
    expect(res.status).toBe(304);
  });

  test("the contract documents the trash", async () => {
    const { call } = await boot();
    const { paths } = (await call("GET", "/openapi.json")).data;
    for (const path of [
      "/api/trash",
      "/api/trash/notes/{id}",
      "/api/trash/views/{id}",
      "/api/notes/{id}/restore",
      "/api/views/{id}/restore",
    ])
      expect([path, paths[path]]).toEqual([path, expect.anything()]);
  });
});
