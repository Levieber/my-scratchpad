import { afterEach, describe, expect, test } from "bun:test";

import { ownerStore, type TestServer, testServer, testStore } from "@test/support";
import * as Effect from "effect/Effect";

import type { UserStoreShape } from "@/app/storage/store";
import type { ActivityEntry } from "@/modules/activity/domain/activity";
import { CLOCK_SLACK_MS } from "@/modules/activity/storage/activity";
import { parseArchive } from "@/modules/data/domain/archive";
import { TRASH_DAYS } from "@/modules/notes/domain/trash";
import { REVISION_WINDOW_MS } from "@/modules/notes/storage/revisions";
import type { Note, Revision, ShareResult, View } from "@/shared/domain/domain";

const servers: TestServer[] = [];
let storeFixture: Awaited<ReturnType<typeof testStore>> | undefined;

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
  await storeFixture?.dispose();
  storeFixture = undefined;
});

async function boot(options: { token?: string } = {}) {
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

async function clockedStore() {
  storeFixture = await testStore();
  const { run, advance } = storeFixture;
  const store = <A, E>(f: (store: UserStoreShape) => Effect.Effect<A, E>) =>
    run(Effect.flatMap(ownerStore, f));
  return { store, advance };
}

describe("activity log: every write recorded", () => {
  test("records note create, edit (patch, append, replace, move), delete, restore, purge and import", async () => {
    const { call } = await boot();

    // Create note as claude-code
    const created = (
      await call(
        "POST",
        "/api/notes",
        { id: "act-note-0001", body: "# Plan\n- [ ] one" },
        { "x-pad-author": "claude-code" },
      )
    ).data as Note;
    const revsAfterCreate = (await call("GET", `/api/notes/${created.id}/revisions`))
      .data as Revision[];

    // Edit by a different author (human) -> new revision & activity entry
    await call(
      "PATCH",
      `/api/notes/${created.id}`,
      { body: "# Plan\n- [x] one" },
      { "x-pad-author": "human" },
    );

    // No-op PATCH writes no activity entry
    await call(
      "PATCH",
      `/api/notes/${created.id}`,
      { body: "# Plan\n- [x] one" },
      { "x-pad-author": "codex-cli" },
    );

    // Append by another author
    await call(
      "POST",
      `/api/notes/${created.id}/append`,
      { text: "- [ ] two" },
      { "x-pad-author": "codex-cli" },
    );

    // Replace by another author
    await call(
      "POST",
      `/api/notes/${created.id}/replace`,
      { edits: [{ old: "- [ ] two", new: "- [x] two" }] },
      { "x-pad-author": "gemini" },
    );

    // Move under a parent page without changing content
    const parent = (await call("POST", "/api/notes", { id: "act-page-0001", body: "# Parent" }))
      .data as Note;
    await call(
      "PATCH",
      `/api/notes/${created.id}`,
      { parent_id: parent.id },
      { "x-pad-author": "claude-code" },
    );

    // Delete, restore, delete again, purge
    await call("DELETE", `/api/notes/${created.id}`, undefined, { "x-pad-author": "claude-code" });
    await call("POST", `/api/notes/${created.id}/restore`, undefined, { "x-pad-author": "human" });
    await call("DELETE", `/api/notes/${created.id}`, undefined, { "x-pad-author": "human" });
    await call("DELETE", `/api/trash/notes/${created.id}`, undefined, {
      "x-pad-author": "human",
    });

    // Import (v1 bare array, no activity list) -> note.import
    await call("POST", "/api/import", [{ id: "act-imp-00001", body: "Imported note" }], {
      "x-pad-author": "import-bot",
    });

    const all = (await call("GET", "/api/activity")).data as ActivityEntry[];
    // Newest first
    const summary = all.map((e) => [e.action, e.author, e.target]);
    expect(summary).toEqual([
      ["note.import", "import-bot", "act-imp-00001"],
      ["note.purge", "human", created.id],
      ["note.delete", "human", created.id],
      ["note.restore", "human", created.id],
      ["note.delete", "claude-code", created.id],
      ["note.edit", "claude-code", created.id],
      ["note.create", "human", parent.id],
      ["note.edit", "gemini", created.id],
      ["note.edit", "codex-cli", created.id],
      ["note.edit", "human", created.id],
      ["note.create", "claude-code", created.id],
    ]);

    // Creation points at its revision
    const createEntry = all.at(-1)!;
    expect(createEntry.detail).toEqual({ revision_id: revsAfterCreate[0]!.id });
    expect(createEntry.reviewed_at).toBeNull();

    // Parent-only move records previous_parent_id
    const moveEntry = all.find(
      (e) => e.action === "note.edit" && e.author === "claude-code" && e.target === created.id,
    )!;
    expect(moveEntry.detail).toEqual({ previous_parent_id: null });

    // Delete, restore, purge, import have detail: null; purge stays in log after note is gone
    expect(all.find((e) => e.action === "note.purge")?.detail).toBeNull();
    expect(all.find((e) => e.action === "note.import")?.detail).toBeNull();
  });

  test("records view create, copy, update (with previous settings), delete, restore and purge", async () => {
    const { call } = await boot();

    const v = (
      await call(
        "POST",
        "/api/views",
        {
          name: "Tasks",
          query: "#todo",
          layout: "table",
          options: { sort: { by: "title" } },
        },
        { "x-pad-author": "claude-code" },
      )
    ).data as View;

    const copy = (
      await call(
        "POST",
        `/api/views/${v.id}/copy`,
        { name: "Tasks copy" },
        { "x-pad-author": "human" },
      )
    ).data as View;

    await call(
      "PATCH",
      `/api/views/${v.id}`,
      { name: "Open tasks", query: "#todo -#done", layout: "board", options: { sort: null } },
      { "x-pad-author": "codex-cli" },
    );

    // No-op PATCH writes no activity entry
    await call(
      "PATCH",
      `/api/views/${v.id}`,
      { name: "Open tasks" },
      { "x-pad-author": "codex-cli" },
    );

    await call("DELETE", `/api/views/${v.id}`, undefined, { "x-pad-author": "claude-code" });
    await call("POST", `/api/views/${v.id}/restore`, undefined, { "x-pad-author": "human" });
    await call("DELETE", `/api/views/${v.id}`, undefined, { "x-pad-author": "human" });
    await call("DELETE", `/api/trash/views/${v.id}`, undefined, { "x-pad-author": "human" });

    const all = (await call("GET", "/api/activity")).data as ActivityEntry[];
    expect(all.map((e) => [e.action, e.author, e.target])).toEqual([
      ["view.purge", "human", v.id],
      ["view.delete", "human", v.id],
      ["view.restore", "human", v.id],
      ["view.delete", "claude-code", v.id],
      ["view.update", "codex-cli", v.id],
      ["view.create", "human", copy.id],
      ["view.create", "claude-code", v.id],
    ]);

    const updated = all.find((e) => e.action === "view.update")!;
    expect(updated.detail).toEqual({
      previous: {
        name: "Tasks",
        query: "#todo",
        layout: "table",
        options: { sort: { by: "title" } },
      },
    });
  });

  test("records share, unshare (without ever storing tokens), pin and unpin; skips idempotent repeats", async () => {
    const { call } = await boot();
    const linked = (await call("POST", "/api/notes", { id: "act-lnk-00001", body: "# Linked" }))
      .data as Note;
    const hub = (
      await call("POST", "/api/notes", { id: "act-hub-00001", body: `# Hub\n[[${linked.id}]]` })
    ).data as Note;

    // Share with links=true; repeat is idempotent and adds no duplicate entry
    const shared = (
      await call(
        "POST",
        `/api/notes/${hub.id}/share`,
        { links: true },
        { "x-pad-author": "claude-code" },
      )
    ).data as ShareResult;
    await call(
      "POST",
      `/api/notes/${hub.id}/share`,
      { links: true },
      { "x-pad-author": "claude-code" },
    );

    // Unshare revokes hub and linked; repeat does nothing
    await call("DELETE", `/api/notes/${hub.id}/share`, undefined, { "x-pad-author": "human" });
    await call("DELETE", `/api/notes/${hub.id}/share`, undefined, { "x-pad-author": "human" });

    // Pin & repeat (skipped), unpin & repeat (skipped)
    await call("PUT", `/api/pins/${hub.id}`, undefined, { "x-pad-author": "claude-code" });
    await call("PUT", `/api/pins/${hub.id}`, undefined, { "x-pad-author": "claude-code" });
    await call("DELETE", `/api/pins/${hub.id}`, undefined, { "x-pad-author": "human" });
    await call("DELETE", `/api/pins/${hub.id}`, undefined, { "x-pad-author": "human" });

    const all = (await call("GET", "/api/activity")).data as ActivityEntry[];
    expect(all.map((e) => [e.action, e.author, e.target])).toEqual([
      ["note.unpin", "human", hub.id],
      ["note.pin", "claude-code", hub.id],
      ["note.unshare", "human", hub.id],
      ["note.unshare", "human", linked.id],
      ["note.share", "claude-code", linked.id],
      ["note.share", "claude-code", hub.id],
      ["note.create", "human", hub.id],
      ["note.create", "human", linked.id],
    ]);

    // What brought a link in is kept, for undoing: it goes with that one.
    expect(all[2]!.detail).toBeNull();
    expect(all[3]!.detail).toEqual({ via: hub.id });

    // Share tokens must NEVER appear anywhere in activity entries
    const serialized = JSON.stringify(all);
    expect(serialized).not.toContain(shared.share.token);
    expect(serialized).not.toContain(shared.linked[0]!.token);
  });

  test("failed writes append nothing to the activity log", async () => {
    const { call } = await boot();
    const note = (await call("POST", "/api/notes", { body: "original" })).data as Note;
    const stale = note.updated_at;
    await call("PATCH", `/api/notes/${note.id}`, { body: "v2" }, { "x-pad-author": "claude-code" });

    const countBefore = ((await call("GET", "/api/activity")).data as ActivityEntry[]).length;
    expect(countBefore).toBe(2);
    expect(
      (await call("PATCH", `/api/notes/${note.id}`, { body: "stale write" }, { "if-match": stale }))
        .status,
    ).toBe(412);
    expect(
      (await call("DELETE", `/api/notes/${note.id}`, undefined, { "if-match": stale })).status,
    ).toBe(412);
    expect((await call("POST", `/api/notes/${note.id}/restore`)).status).toBe(404);

    const countAfter = ((await call("GET", "/api/activity")).data as ActivityEntry[]).length;
    expect(countAfter).toBe(countBefore);
  });
});

describe("activity log: folding and expiry", () => {
  test("edits folded into one revision are one entry; later edits or another author add a new entry", async () => {
    const { store, advance } = await clockedStore();
    const n = await store((s) => s.create({ body: "a" }, "human"));
    await advance(60_000);
    await store((s) => s.update(n.id, { body: "a\nb" }, "human"));

    // Still one activity entry (folded into the creation revision)
    const afterFold = await store((s) => s.activity());
    expect(afterFold).toHaveLength(1);
    expect(afterFold[0]).toMatchObject({ action: "note.create", author: "human", target: n.id });
    const [rev1] = await store((s) => s.revisions(n.id));
    expect(afterFold[0]!.detail).toEqual({ revision_id: rev1!.id });
    expect(afterFold[0]!.created_at).toBe(rev1!.updated_at);

    // After the 5-minute window: new revision and new activity entry
    await advance(REVISION_WINDOW_MS);
    await store((s) => s.update(n.id, { body: "a\nb\nc" }, "human"));
    await advance(30_000);
    await store((s) => s.update(n.id, { body: "a\nb\nc\nd" }, "human"));

    const afterSecond = await store((s) => s.activity());
    expect(afterSecond).toHaveLength(2);
    expect(afterSecond.map((e) => e.action)).toEqual(["note.edit", "note.create"]);

    // Another author inside the window creates a separate entry
    await store((s) => s.update(n.id, { body: "a\nb\nc\nd\ne" }, "claude-code"));
    const afterAgent = await store((s) => s.activity());
    expect(afterAgent).toHaveLength(3);
    expect(afterAgent[0]).toMatchObject({ action: "note.edit", author: "claude-code" });

    // Going back to an earlier text is a revision, so it is an entry too
    await store((s) => s.update(n.id, { body: "a\nb\nc\nd" }, "claude-code"));
    const afterUndo = await store((s) => s.activity());
    expect(afterUndo.map((e) => e.author)).toEqual([
      "claude-code",
      "claude-code",
      "human",
      "human",
    ]);
  });

  test("lists writes newest first in the order they were made, within one millisecond too", async () => {
    // The clock stands still: each edit moves the note's version a millisecond past the last, so
    // its entry is ahead of the clock when the delete after it is logged.
    const { store } = await clockedStore();
    const n = await store((s) => s.create({ body: "a" }));
    await store((s) => s.update(n.id, { body: "b" }, "claude-code"));
    await store((s) => s.update(n.id, { body: "c" }, "gemini"));
    await store((s) => s.delete(n.id));
    const all = await store((s) => s.activity());
    expect(all.map((e) => [e.action, e.author])).toEqual([
      ["note.delete", "human"],
      ["note.edit", "gemini"],
      ["note.edit", "claude-code"],
      ["note.create", "human"],
    ]);
  });

  test("purgeExpired logs note.purge and view.purge in the same transaction", async () => {
    const { store, advance } = await clockedStore();
    const n = await store((s) => s.create({ body: "expiring" }));
    const v = await store((s) => s.createView({ name: "Old", query: "#old" }));
    await store((s) => s.delete(n.id));
    await store((s) => s.deleteView(v.id));

    await advance((TRASH_DAYS + 1) * 24 * 60 * 60 * 1000);
    expect(await store((s) => s.purgeExpired)).toEqual({ notes: 1, views: 1 });
    // The server's own doing, which no agent has to answer for.
    expect(await store((s) => s.activityCount({ author: "agent" }))).toBe(0);

    const all = await store((s) => s.activity());
    expect(all.slice(0, 2).map((e) => [e.action, e.target])).toEqual(
      expect.arrayContaining([
        ["note.purge", n.id],
        ["view.purge", v.id],
      ]),
    );
  });
});

describe("activity log: dates ahead of the clock", () => {
  const START = "2026-09-29T10:00:00.000Z";
  const FUTURE = "2031-01-01T00:00:00.000Z";
  const archive = {
    format: "pad-export",
    version: 2,
    notes: [{ id: "from-future-01", body: "later", created_at: FUTURE, updated_at: FUTURE }],
    activity: [
      {
        created_at: FUTURE,
        author: "human",
        action: "note.create",
        target: "from-future-01",
        detail: { revision_index: 0 },
        reviewed_at: null,
      },
    ],
  };
  const importing = (s: UserStoreShape) => {
    const parsed = parseArchive(archive);
    if (!parsed.ok) throw new Error("the archive doesn't parse");
    return s.importArchive(parsed.archive, "human");
  };

  test("an imported future entry keeps its date, and new ones get the current one", async () => {
    const { store, advance } = await clockedStore();
    await store(importing);
    const n = await store((s) => s.create({ body: "today" }));
    await advance(1000);
    await store((s) => s.delete(n.id));

    const all = await store((s) => s.activity());
    expect(all.map((e) => [e.action, e.target, e.created_at])).toEqual([
      ["note.create", "from-future-01", FUTURE],
      ["note.delete", n.id, "2026-09-29T10:00:01.000Z"],
      ["note.create", n.id, START],
    ]);
    // Its date is part of what tells an entry already there, so it can't be moved on the way in.
    expect((await store(importing)).activity).toEqual({ created: 0, skipped: 1 });
  });

  test("an edit or a move of a note dated in the future is logged when it was made", async () => {
    const { store } = await clockedStore();
    await store(importing);
    const page = await store((s) => s.create({ title: "Page" }));
    const id = "from-future-01";
    const edited = await store((s) => s.update(id, { body: "new" }, "claude-code"));
    // Folds into the edit before it, which dates that entry again.
    await store((s) => s.update(id, { body: "newer" }, "claude-code"));
    await store((s) => s.update(id, { parent_id: page.id }, "gemini"));

    // The version still moves on from the note's own, or If-Match would take an old one.
    expect(edited.updated_at > FUTURE).toBe(true);
    const mine = await store((s) => s.activity({ target: id }));
    expect(mine.map((e) => [e.author, e.action, e.created_at])).toEqual([
      ["human", "note.create", FUTURE],
      ["gemini", "note.edit", START],
      ["claude-code", "note.edit", START],
    ]);
  });

  test("a clock set back a little keeps the order; set back further, the date is right", async () => {
    const { store, advance } = await clockedStore();
    const first = await store((s) => s.create({ body: "first" }));
    await advance(-CLOCK_SLACK_MS);
    const second = await store((s) => s.create({ body: "second" }));
    await advance(-1);
    const third = await store((s) => s.create({ body: "third" }));

    const all = await store((s) => s.activity());
    expect(all.map((e) => [e.target, e.created_at])).toEqual([
      [second.id, START],
      [first.id, START],
      [third.id, new Date(Date.parse(START) - CLOCK_SLACK_MS - 1).toISOString()],
    ]);
  });
});

describe("GET /api/activity: filtering, paging, HTTP semantics", () => {
  test("filters by author (name and agent), since, target, reviewed, and pages", async () => {
    const { store, advance } = await clockedStore();
    const n1 = await store((s) => s.create({ body: "one" }, "human"));
    await advance(10_000);
    const tMid = new Date(Date.parse(n1.created_at) + 10_000).toISOString();
    await store((s) => s.update(n1.id, { body: "one-edited" }, "claude-code"));
    await advance(10_000);
    const n2 = await store((s) => s.create({ body: "two" }, "codex-cli"));

    // All entries newest first
    const all = await store((s) => s.activity());
    expect(all.map((e) => [e.author, e.target])).toEqual([
      ["codex-cli", n2.id],
      ["claude-code", n1.id],
      ["human", n1.id],
    ]);

    // Filter by author: agent (anyone but human) vs specific name
    expect((await store((s) => s.activity({ author: "agent" }))).map((e) => e.author)).toEqual([
      "codex-cli",
      "claude-code",
    ]);
    expect(
      (await store((s) => s.activity({ author: "CLAUDE-CODE" }))).map((e) => e.author),
    ).toEqual(["claude-code"]);
    expect((await store((s) => s.activity({ author: "human" }))).map((e) => e.author)).toEqual([
      "human",
    ]);

    // Filter by since
    expect((await store((s) => s.activity({ since: tMid }))).map((e) => e.author)).toEqual([
      "codex-cli",
      "claude-code",
    ]);

    // Filter by target
    expect((await store((s) => s.activity({ target: n1.id }))).map((e) => e.author)).toEqual([
      "claude-code",
      "human",
    ]);

    // Filter by reviewed
    expect(await store((s) => s.activity({ reviewed: true }))).toEqual([]);
    expect(await store((s) => s.activity({ reviewed: false }))).toHaveLength(3);

    // Paging
    const p1 = await store((s) => s.activity({ limit: 2, offset: 0 }));
    const p2 = await store((s) => s.activity({ limit: 2, offset: 2 }));
    expect([...p1, ...p2]).toEqual(all);
  });

  test("HTTP query params, ETag/304, auth, 405, and invalid params", async () => {
    const { call } = await boot({ token: "secret" });
    const auth = { authorization: "Bearer secret" };

    expect((await call("GET", "/api/activity")).status).toBe(401);
    const post = await call("POST", "/api/activity", {}, auth);
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toContain("GET");

    const n = (
      await call(
        "POST",
        "/api/notes",
        { body: "hello" },
        { ...auth, "x-pad-author": "claude-code" },
      )
    ).data as Note;

    const first = await call("GET", "/api/activity?author=agent&reviewed=false", undefined, auth);
    expect(first.status).toBe(200);
    expect(first.data).toHaveLength(1);
    expect(first.data[0]).toMatchObject({ action: "note.create", target: n.id, reviewed_at: null });
    const etag = first.headers.get("etag") ?? "";
    expect(etag).toMatch(/^W\/"/);

    // Conditional GET returns 304 when unchanged
    const notMod = await call("GET", "/api/activity?author=agent&reviewed=false", undefined, {
      ...auth,
      "if-none-match": etag,
    });
    expect(notMod.status).toBe(304);

    // Invalid query params
    expect((await call("GET", "/api/activity?since=not-a-date", undefined, auth)).data.error).toBe(
      "invalidParam",
    );
    expect((await call("GET", "/api/activity?reviewed=maybe", undefined, auth)).data.error).toBe(
      "invalidParam",
    );
  });
});

describe("activity log: export and import round-trip", () => {
  test("exports activity in v2, imports it into another server with remapped revision ids, and compares equal", async () => {
    const source = await boot();
    const a = (
      await source.call(
        "POST",
        "/api/notes",
        { id: "exp-note-0001", body: "# Alpha\nv1" },
        { "x-pad-author": "human" },
      )
    ).data as Note;
    const b = (
      await source.call(
        "POST",
        "/api/notes",
        { id: "exp-note-0002", body: "# Beta" },
        { "x-pad-author": "claude-code" },
      )
    ).data as Note;
    await source.call(
      "PATCH",
      `/api/notes/${a.id}`,
      { body: "# Alpha\nv2" },
      { "x-pad-author": "claude-code" },
    );
    const view = (
      await source.call(
        "POST",
        "/api/views",
        { name: "All", query: "#a", layout: "list" },
        { "x-pad-author": "human" },
      )
    ).data as View;
    await source.call(
      "PATCH",
      `/api/views/${view.id}`,
      { query: "#b", layout: "table" },
      { "x-pad-author": "claude-code" },
    );
    await source.call("PUT", `/api/pins/${a.id}`, undefined, { "x-pad-author": "human" });
    const shared = (
      await source.call("POST", `/api/notes/${b.id}/share`, undefined, {
        "x-pad-author": "claude-code",
      })
    ).data as ShareResult;

    const exported = (await source.call("GET", "/api/export?deleted=true")).data;
    expect(Array.isArray(exported.activity)).toBe(true);
    expect(exported.activity).toHaveLength(7);
    // Share token never appears in exported activity
    expect(JSON.stringify(exported.activity)).not.toContain(shared.share.token);

    // Import into a server that already has a note so revision IDs are guaranteed to shift!
    const target = await boot();
    await target.call("POST", "/api/notes", { id: "pre-note-0001", body: "already here" });

    const imported = await target.call("POST", "/api/import", exported);
    expect(imported.status).toBe(200);
    expect(imported.data.failed).toEqual([]);
    expect(imported.data.activity).toEqual({ created: 7, skipped: 0 });

    // Re-importing the exact same archive skips all activity entries and writes nothing new
    const again = await target.call("POST", "/api/import", exported);
    expect(again.data.activity).toEqual({ created: 0, skipped: 7 });

    // Verify revision_id in target's activity points to the ACTUAL revision of note `a` on target!
    const targetActivity = (await target.call("GET", `/api/activity?target=${a.id}`))
      .data as ActivityEntry[];
    const editEntry = targetActivity.find((e) => e.action === "note.edit")!;
    expect(editEntry.detail?.revision_id).toBeNumber();
    const revOnTarget = (
      await target.call("GET", `/api/notes/${a.id}/revisions/${editEntry.detail!.revision_id}`)
    ).data;
    expect(revOnTarget.body).toBe("# Alpha\nv2");

    const createEntry = targetActivity.find((e) => e.action === "note.create")!;
    const createRevOnTarget = (
      await target.call("GET", `/api/notes/${a.id}/revisions/${createEntry.detail!.revision_id}`)
    ).data;
    expect(createRevOnTarget.body).toBe("# Alpha\nv1");

    // Clean-room round-trip: empty server -> import -> export -> compare equal!
    // Notes sharing a millisecond tie break on rowid (which flips after re-insert), so compare
    // notes by id while activity, views and pins keep their exact order.
    const clean = await boot();
    await clean.call("POST", "/api/import", exported);
    const reExported = (await clean.call("GET", "/api/export?deleted=true")).data;
    const byId = (list: { id: string }[]) => list.toSorted((x, y) => x.id.localeCompare(y.id));
    expect({ ...reExported, exported_at: 0, notes: byId(reExported.notes) }).toEqual({
      ...exported,
      exported_at: 0,
      notes: byId(exported.notes),
    });
  });

  test("filtered export omits activity", async () => {
    const { call } = await boot();
    await call("POST", "/api/notes", { body: "tagged", tags: ["keep"] });
    const filtered = (await call("GET", "/api/export?tag=keep")).data;
    expect(filtered).not.toHaveProperty("activity");
  });

  test("bad activity item in an archive fails alone while valid entries import", async () => {
    const { call } = await boot();
    const res = await call("POST", "/api/import", {
      format: "pad-export",
      version: 2,
      notes: [{ id: "bad-act-00001", body: "ok" }],
      activity: [
        {
          created_at: "2026-09-29T10:00:00.000Z",
          author: "human",
          action: "note.create",
          target: "bad-act-00001",
          detail: { revision_index: 0 },
          reviewed_at: null,
        },
        { created_at: "not-a-date", author: "human", action: "note.create", target: "x" },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.data.activity).toEqual({ created: 1, skipped: 0 });
    expect(res.data.failed).toMatchObject([{ item: "activity 2" }]);
  });
});
