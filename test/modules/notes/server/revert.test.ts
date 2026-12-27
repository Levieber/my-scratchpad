// Reviewing and undoing what agents change: POST /api/activity/reviewed and /revert, and
// what each kind of change goes back to.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { apiOn, ownerStore, type TestServer, testServer, testStore } from "@test/support";
import * as Effect from "effect/Effect";

import type { UserStoreShape } from "@/app/storage/store";
import {
  type ActivityChange,
  type ActivityEntry,
  REVERT_REASONS,
  type RevertResult,
} from "@/modules/activity/domain/activity";
import { MAX_PINS } from "@/modules/notes/domain/pins";
import type { Note, Share, ShareResult, View } from "@/shared/domain/domain";

const AGENT = "claude-code";
const MINUTE = 60_000;

describe("reverting", () => {
  let fixture: Awaited<ReturnType<typeof testStore>>;
  beforeEach(async () => {
    fixture = await testStore();
  });
  afterEach(() => fixture.dispose());

  const store = <A, E>(f: (s: UserStoreShape) => Effect.Effect<A, E>) =>
    fixture.run(Effect.flatMap(ownerStore, f));
  /** Past the window in which one author's saves are one revision. */
  const later = () => fixture.advance(6 * MINUTE);
  const log = (target?: string) => store((s) => s.activity({ target, limit: 500 }));
  /** The latest entry for `target` whose action is `action`. */
  const entryOf = async (action: string, target: string) =>
    (await log(target)).find((e) => e.action === action)!;
  const revert = (...entries: ActivityEntry[]) => store((s) => s.revert(entries.map((e) => e.id)));
  const byAgent = async () => (await log()).filter((e) => e.author !== "human");
  const note = (id: string) => store((s) => s.get(id));
  const create = (body: string, author = "human") => store((s) => s.create({ body }, author));
  const edit = async (id: string, body: string, author = AGENT) => {
    await later();
    return store((s) => s.update(id, { body }, author));
  };
  const trashed = async () => (await store((s) => s.trashedNotes)).map((n) => n.id);
  const views = () => store((s) => s.views);
  const reasons = (result: { needs_hand: readonly { entry: ActivityEntry; reason: string }[] }) =>
    result.needs_hand.map((c) => [c.entry.action, c.reason]);

  test("an edit goes back to the revision before it, as a write by human, and is reviewed", async () => {
    const n = await store((s) => s.create({ title: "Plan", body: "one", tags: ["a"] }));
    await later();
    await store((s) => s.update(n.id, { title: "Plan B", body: "two", tags: ["b"] }, AGENT));
    const edited = await entryOf("note.edit", n.id);
    await later();
    const result = await revert(edited);

    expect(result.needs_hand).toEqual([]);
    expect(result.reverted).toMatchObject([
      {
        id: edited.id,
        reviewed_at: new Date(Date.parse(edited.created_at) + 6 * MINUTE).toISOString(),
      },
    ]);
    expect(await note(n.id)).toMatchObject({ title: "Plan", body: "one", tags: ["a"] });
    const [latest] = await log(n.id);
    expect(latest).toMatchObject({ action: "note.edit", author: "human", reviewed_at: null });
    // History keeps what was undone.
    expect((await store((s) => s.revisions(n.id))).map((r) => r.author)).toEqual([
      "human",
      AGENT,
      "human",
    ]);
  });

  test("a session is undone newest first, whatever order its ids come in", async () => {
    const n = await create("one");
    await edit(n.id, "two");
    await edit(n.id, "three");
    const made = await create("made", AGENT);
    await edit(made.id, "made more");
    const entries = await byAgent();
    const result = await store((s) => s.revert(entries.map((e) => e.id).toReversed()));
    expect(result.needs_hand).toEqual([]);
    expect(result.reverted).toHaveLength(entries.length);
    expect((await note(n.id)).body).toBe("one");
    expect(await trashed()).toEqual([made.id]);
  });

  test("each step of a revert is a revision of its own, never folded into the person's", async () => {
    const n = await create("one");
    await edit(n.id, "two");
    await edit(n.id, "three");
    await later();
    await revert(...(await byAgent()));
    expect((await store((s) => s.revisions(n.id))).map((r) => r.author)).toEqual([
      "human",
      "human",
      AGENT,
      AGENT,
      "human",
    ]);
  });

  test("a note the person edited after is left untouched, and the rest still reverts", async () => {
    const mine = await create("mine");
    const other = await create("other");
    await edit(mine.id, "mine, by the agent");
    await edit(other.id, "other, by the agent");
    const theirs = await edit(mine.id, "mine, by the agent and me", "human");
    const result = await revert(...(await byAgent()));
    expect(result.needs_hand).toMatchObject([
      {
        entry: { target: mine.id, reviewed_at: null },
        reason: "changedSince",
        changed: { author: "human", at: theirs.updated_at },
      },
    ]);
    expect(result.reverted.map((e) => e.target)).toEqual([other.id]);
    expect((await note(mine.id)).body).toBe("mine, by the agent and me");
    expect((await note(other.id)).body).toBe("other");
  });

  test("one change under a later one isn't undone over it, whoever made that", async () => {
    const n = await create("one");
    await edit(n.id, "two");
    const first = await entryOf("note.edit", n.id);
    await edit(n.id, "three", "codex-cli");
    const result = await revert(first);
    expect(result.needs_hand).toMatchObject([
      { reason: "changedSince", changed: { author: "codex-cli" } },
    ]);
    expect((await note(n.id)).body).toBe("three");
  });

  test("reverting twice, or what someone put back already, changes nothing more", async () => {
    const n = await create("one");
    await edit(n.id, "two");
    const edited = await entryOf("note.edit", n.id);
    await revert(edited);
    const before = (await log()).length;
    const again = await revert(edited);
    expect(again.needs_hand).toEqual([]);
    expect(again.reverted).toHaveLength(1);
    expect((await log()).length).toBe(before);
  });

  test("an edit folded into an earlier one doesn't put what came between out of order", async () => {
    const [a, b] = [await create("# A"), await create("# B")];
    const [made, n] = [await create("made", AGENT), await create("n")];
    await store((s) => s.update(n.id, { body: "n2", parent_id: a.id }, AGENT));
    await fixture.advance(MINUTE);
    await store((s) => s.pin(made.id, AGENT));
    await store((s) => s.update(n.id, { parent_id: b.id }, AGENT));
    await fixture.advance(MINUTE);
    await store((s) => s.update(made.id, { body: "made, more" }, AGENT));
    await store((s) => s.update(n.id, { body: "n3" }, AGENT));
    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    expect(await note(n.id)).toMatchObject({ body: "n", parent_id: null });
    expect(await trashed()).toEqual([made.id]);
  });

  test("a move undone under a page in the trash stays undone once it is restored", async () => {
    const [a, n] = [await create("# A"), await create("n")];
    await store((s) => s.update(n.id, { parent_id: a.id }, AGENT));
    await store((s) => s.delete(a.id));
    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    await store((s) => s.restore(a.id));
    expect((await note(n.id)).parent_id).toBeNull();
  });

  test("what an agent made, then the person restored or shared, stays", async () => {
    const [restored, shared] = [await create("restored", AGENT), await create("shared", AGENT)];
    const v = await store((s) => s.createView({ name: "V", query: "" }, AGENT));
    await store((s) => s.delete(restored.id, AGENT));
    await store((s) => s.deleteView(v.id, AGENT));
    await store((s) => s.restore(restored.id, "human"));
    await store((s) => s.restoreView(v.id, "human"));
    await store((s) => s.share(shared.id, [], "human"));
    const made = (await byAgent()).filter((e) => e.action.endsWith(".create"));
    expect(reasons(await revert(...made))).toEqual([
      ["view.create", "changedSince"],
      ["note.create", "changedSince"],
      ["note.create", "changedSince"],
    ]);
    expect(await trashed()).toEqual([]);
    expect(await store((s) => s.shares)).toHaveLength(1);
  });

  test("a session of opposite changes, reverted twice, needs no hand", async () => {
    const [made, n] = [await create("made", AGENT), await create("n")];
    const v = await store((s) => s.createView({ name: "V", query: "" }, AGENT));
    await store((s) => s.delete(made.id, AGENT));
    await store((s) => s.deleteView(v.id, AGENT));
    await store((s) => s.pin(n.id, AGENT));
    await store((s) => s.unpin(n.id, AGENT));
    await store((s) => s.share(n.id, [], AGENT));
    await store((s) => s.unshare(n.id, AGENT));
    const entries = await byAgent();
    expect((await revert(...entries)).needs_hand).toEqual([]);
    const before = (await log()).length;
    expect((await revert(...entries)).needs_hand).toEqual([]);
    expect((await log()).length).toBe(before);
    expect(await trashed()).toEqual([made.id]);
    expect(await store((s) => s.shares)).toEqual([]);
    expect(await store((s) => s.pins)).toEqual([]);
  });

  test("a move goes back to the page before, unless the note was moved since", async () => {
    const [a, b, n] = [await create("# A"), await create("# B"), await create("# N")];
    await store((s) => s.update(n.id, { parent_id: a.id }, "human"));
    await store((s) => s.update(n.id, { parent_id: b.id }, AGENT));
    const [moved] = await byAgent();
    expect((await revert(moved!)).needs_hand).toEqual([]);
    expect((await note(n.id)).parent_id).toBe(a.id);

    await store((s) => s.update(n.id, { parent_id: b.id }, AGENT));
    const [again] = await byAgent();
    await store((s) => s.update(n.id, { parent_id: null }, "human"));
    expect(reasons(await revert(again!))).toEqual([["note.edit", "changedSince"]]);
    expect((await note(n.id)).parent_id).toBeNull();
  });

  test("two moves and an edit, in one go", async () => {
    const [a, b, n] = [await create("# A"), await create("# B"), await create("n")];
    await later();
    await store((s) => s.update(n.id, { parent_id: a.id }, AGENT));
    await later();
    await store((s) => s.update(n.id, { parent_id: b.id, body: "n, changed" }, AGENT));
    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    expect(await note(n.id)).toMatchObject({ body: "n", parent_id: null });
  });

  test("the page it was under, in the trash now, needs a hand", async () => {
    const [a, n] = [await create("# A"), await create("n")];
    await store((s) => s.update(n.id, { parent_id: a.id }, "human"));
    await store((s) => s.update(n.id, { parent_id: null }, AGENT));
    const [moved] = await byAgent();
    await store((s) => s.delete(a.id, "human"));
    expect(reasons(await revert(moved!))).toEqual([["note.edit", "pageGone"]]);
  });

  test("a created note goes to the trash; the person's own writing in it keeps it", async () => {
    const gone = await create("gone", AGENT);
    const kept = await create("kept", AGENT);
    const filed = await create("filed", AGENT);
    const page = await create("# Page");
    await edit(gone.id, "gone, more", "codex-cli");
    await edit(kept.id, "kept, with mine", "human");
    await edit(kept.id, "kept, with mine and more", AGENT);
    await store((s) => s.update(filed.id, { parent_id: page.id }, "human"));
    const made = (await byAgent()).filter((e) => e.action === "note.create");
    const result = await revert(...made);
    expect(await trashed()).toEqual([gone.id]);
    expect(result.needs_hand.map((c) => [c.entry.target, c.reason])).toEqual([
      [filed.id, "changedSince"],
      [kept.id, "changedSince"],
    ]);
  });

  test("an imported note goes to the trash, with the edits an agent made to it", async () => {
    await store((s) =>
      s.importArchive(
        {
          version: 2,
          notes: [{ id: "imported-0001", body: "imported" }],
          views: [],
          pins: [],
          activity: [],
          files: [],
          hasActivity: false,
          rejected: [],
        },
        AGENT,
      ),
    );
    await edit("imported-0001", "imported, more");
    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    expect(await trashed()).toEqual(["imported-0001"]);
  });

  test("a delete is restored and a restore deleted, unless the person did it again since", async () => {
    const n = await create("n");
    await store((s) => s.delete(n.id, AGENT));
    const [deleted] = await byAgent();
    await revert(deleted!);
    expect(await trashed()).toEqual([]);

    await store((s) => s.delete(n.id, "human"));
    expect(reasons(await revert(deleted!))).toEqual([["note.delete", "changedSince"]]);
    expect(await trashed()).toEqual([n.id]);

    await store((s) => s.restore(n.id, AGENT));
    const restored = await entryOf("note.restore", n.id);
    expect(restored.author).toBe(AGENT);
    expect((await revert(restored)).needs_hand).toEqual([]);
    expect(await trashed()).toEqual([n.id]);
  });

  test("a restored note the person has edited since stays", async () => {
    const n = await create("n");
    await store((s) => s.delete(n.id, "human"));
    await store((s) => s.restore(n.id, AGENT));
    const restored = await entryOf("note.restore", n.id);
    await edit(n.id, "n, again", "human");
    expect(reasons(await revert(restored))).toEqual([["note.restore", "changedSince"]]);
  });

  test("an edit of a note in the trash, or deleted for good, needs a hand", async () => {
    const [a, b] = [await create("a"), await create("b")];
    await edit(a.id, "a2");
    await edit(b.id, "b2");
    const entries = await byAgent();
    await store((s) => s.delete(a.id));
    await store((s) => s.delete(b.id));
    await store((s) => s.purge(b.id));
    expect(reasons(await revert(...entries))).toEqual([
      ["note.edit", "deletedForGood"],
      ["note.edit", "inTrash"],
    ]);
  });

  test("a purge can't be reverted, nor the rest stopped by it", async () => {
    const [a, b] = [await create("a"), await create("b")];
    await edit(b.id, "b2");
    await store((s) => s.delete(a.id, AGENT));
    await store((s) => s.purge(a.id, AGENT));
    const result = await revert(...(await byAgent()));
    expect(reasons(result)).toEqual([
      ["note.purge", "deletedForGood"],
      ["note.delete", "deletedForGood"],
    ]);
    expect(REVERT_REASONS.deletedForGood).toContain("Back up and restore");
    expect(result.needs_hand[0]!.entry.title).toBeNull();
    expect((await note(b.id)).body).toBe("b");
  });

  test("an agent's edits of a note it then deleted are all undone", async () => {
    const n = await create("n");
    await edit(n.id, "n2");
    await store((s) => s.delete(n.id, AGENT));
    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    expect((await note(n.id)).body).toBe("n");
  });

  test("a share is unshared, with what it brought in; an unshare gets a new link", async () => {
    const [hub, linked] = [await create("hub"), await create("linked")];
    await store((s) => s.share(hub.id, [linked.id], AGENT));
    const shares = () => store((s) => s.shares);
    expect(await shares()).toHaveLength(2);
    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    expect(await shares()).toEqual([]);

    const { share } = await store((s) => s.share(hub.id, [], "human"));
    await store((s) => s.unshare(hub.id, AGENT));
    expect((await revert(await entryOf("note.unshare", hub.id))).needs_hand).toEqual([]);
    const [again] = await shares();
    expect(again!.note_id).toBe(hub.id);
    expect(again!.token).not.toBe(share.token);
  });

  test("a note another's link brought in is shared again by it, or not at all", async () => {
    const [hub, linked] = [await create("hub"), await create("linked")];
    const shared = async () => (await store((s) => s.shares)).map((s) => [s.note_id, s.via]);
    await store((s) => s.share(hub.id, [linked.id], "human"));
    await store((s) => s.unshare(hub.id, AGENT));
    const own = await entryOf("note.unshare", linked.id);
    expect(reasons(await revert(own))).toEqual([["note.unshare", "linkGone"]]);
    expect(await shared()).toEqual([]);

    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    expect(await shared()).toEqual([
      [hub.id, null],
      [linked.id, hub.id],
    ]);
    await later();
    await store((s) => s.unshare(linked.id, AGENT));
    expect((await revert(await entryOf("note.unshare", linked.id))).needs_hand).toEqual([]);
    await store((s) => s.unshare(hub.id, "human"));
    expect(await shared()).toEqual([]);
  });

  test("a renewed link stays: the one before it can't come back", async () => {
    const [hub, linked] = [await create("hub"), await create("linked")];
    await store((s) => s.share(hub.id, [linked.id], "human"));
    const { token } = await store((s) => s.renewShare(hub.id, AGENT));
    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    const left = await store((s) => s.shares);
    expect(left.map((s) => s.note_id).toSorted()).toEqual([hub.id, linked.id].toSorted());
    expect(left.find((s) => s.note_id === hub.id)?.token).toBe(token);
  });

  test("a link an agent gave a standard address stays, and the person is told why", async () => {
    const { id } = await create("hub");
    await store((s) => s.share(id, [], "human"));
    await store((s) => s.share(id, [], AGENT, "standard"));
    expect(reasons(await revert(...(await byAgent())))).toEqual([["note.share", "linkExposed"]]);
    expect(await store((s) => s.shares)).toHaveLength(1);
  });

  test("a share the person made or added to since stays", async () => {
    const [hub, linked] = [await create("hub"), await create("linked")];
    await store((s) => s.share(hub.id, [], AGENT));
    const shared = await entryOf("note.share", hub.id);
    await store((s) => s.share(hub.id, [linked.id], "human"));
    expect(reasons(await revert(shared))).toEqual([["note.share", "changedSince"]]);
    await store((s) => s.unshare(hub.id, "human"));
    await store((s) => s.share(hub.id, [], "human"));
    expect(reasons(await revert(shared))).toEqual([["note.share", "changedSince"]]);
    expect(await store((s) => s.shares)).toHaveLength(1);
  });

  test("a link that a brought-in note brought in comes back too", async () => {
    const [a, b, c] = [await create("a"), await create("b"), await create("c")];
    await store((s) => s.share(a.id, [b.id]));
    await store((s) => s.share(b.id, [c.id]));
    await later();
    await store((s) => s.unshare(a.id, AGENT));
    expect(await store((s) => s.shares)).toEqual([]);

    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    const via = (await store((s) => s.shares)).map((r) => [r.note_id, r.via]);
    expect(new Map(via as [string, string | null][])).toEqual(
      new Map([
        [a.id, null],
        [b.id, a.id],
        [c.id, b.id],
      ]),
    );
  });

  test("a share stays when a note it brought in brought in one of the person's", async () => {
    const [a, b, c] = [await create("a"), await create("b"), await create("c")];
    await store((s) => s.share(a.id, [b.id], AGENT));
    await later();
    await store((s) => s.share(b.id, [c.id]));

    expect(reasons(await revert(await entryOf("note.share", a.id)))).toEqual([
      ["note.share", "changedSince"],
    ]);
    expect((await store((s) => s.shares)).map((r) => r.note_id).toSorted()).toEqual(
      [a.id, b.id, c.id].toSorted(),
    );
  });

  test("a pin is undone either way, and with every pin taken needs a hand", async () => {
    const [a, b] = [await create("a"), await create("b")];
    await store((s) => s.pin(a.id, AGENT));
    await store((s) => s.pin(b.id, "human"));
    await store((s) => s.unpin(b.id, AGENT));
    const entries = await byAgent();
    expect((await revert(...entries)).needs_hand).toEqual([]);
    expect((await store((s) => s.pins)).map((n) => n.id)).toEqual([b.id]);

    await store((s) => s.unpin(b.id, AGENT));
    const unpinned = await entryOf("note.unpin", b.id);
    for (let i = 0; i < MAX_PINS; i++) {
      const { id } = await create(`pin ${i}`);
      await store((s) => s.pin(id));
    }
    expect(reasons(await revert(unpinned))).toEqual([["note.unpin", "pinLimit"]]);
  });

  test("a view goes back to its settings, a created one to the trash, a deleted one comes back", async () => {
    const v = await store((s) =>
      s.createView({ name: "Tasks", query: "#todo", options: { sort: { by: "title" }, new: 1 } }),
    );
    await store((s) =>
      s.updateView(
        v.id,
        { name: "T", query: "#x", layout: "board", options: { sort: null } },
        AGENT,
      ),
    );
    await store((s) => s.updateView(v.id, { query: "#y" }, AGENT));
    const made = await store((s) => s.createView({ name: "Made", query: "" }, AGENT));
    await store((s) => s.deleteView(v.id, AGENT));
    expect((await revert(...(await byAgent()))).needs_hand).toEqual([]);
    expect(await views()).toEqual([v]);
    expect((await store((s) => s.trashedViews)).map((t) => t.id)).toEqual([made.id]);

    await store((s) => s.deleteView(v.id, "human"));
    await store((s) => s.restoreView(v.id, AGENT));
    expect((await revert(await entryOf("view.restore", v.id))).needs_hand).toEqual([]);
    expect(await views()).toEqual([]);
  });

  test("a view the person changed since stays as it is, and says so", async () => {
    const v = await store((s) => s.createView({ name: "Tasks", query: "#todo" }, AGENT));
    await store((s) => s.updateView(v.id, { query: "#doing" }, AGENT));
    await store((s) => s.updateView(v.id, { layout: "board" }, "human"));
    const result = await revert(...(await byAgent()));
    expect(reasons(result)).toEqual([
      ["view.update", "changedSince"],
      ["view.create", "changedSince"],
    ]);
    expect((await views())[0]).toMatchObject({ query: "#doing", layout: "board" });
  });

  test("a view whose old name another has now needs a hand", async () => {
    const v = await store((s) => s.createView({ name: "Tasks", query: "#todo" }));
    await store((s) => s.updateView(v.id, { name: "Old tasks" }, AGENT));
    await store((s) => s.createView({ name: "tasks", query: "#new" }));
    expect(reasons(await revert(...(await byAgent())))).toEqual([["view.update", "nameTaken"]]);
  });

  test("a change made again within the window is no longer reviewed", async () => {
    const n = await create("one");
    await edit(n.id, "two");
    const edited = await entryOf("note.edit", n.id);
    await store((s) => s.reviewActivity([edited.id]));
    await fixture.advance(MINUTE);
    await store((s) => s.update(n.id, { body: "three" }, AGENT));
    expect(await entryOf("note.edit", n.id)).toMatchObject({ id: edited.id, reviewed_at: null });
  });

  test("an unknown id undoes nothing", async () => {
    const n = await create("one");
    await edit(n.id, "two");
    const edited = await entryOf("note.edit", n.id);
    const failed = await store((s) => Effect.flip(s.revert([edited.id, 9999])));
    expect(failed).toMatchObject({ _tag: "ActivityNotFound", id: 9999 });
    expect((await note(n.id)).body).toBe("two");
  });
});

describe("the API", () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await testServer();
  });
  afterEach(() => server.stop());
  const api = () => apiOn(server.url, AGENT);
  const send = async (method: string, path: string, body?: string, type = "application/json") => {
    const res = await fetch(new URL(path, server.url), {
      method,
      headers: { "content-type": type },
      ...(body !== undefined && { body }),
    });
    return { status: res.status, headers: res.headers, data: await res.json() };
  };
  const entries = (query = "") => api()<ActivityEntry[]>("GET", `/api/activity${query}`);

  test("an entry carries its note's title or view's name, in the trash too, none once purged", async () => {
    const n = await api()<Note>("POST", "/api/notes", { title: "Plan" });
    const v = await api()<View>("POST", "/api/views", { name: "Tasks", query: "#todo" });
    await api()("DELETE", `/api/notes/${n.id}`);
    expect(new Set((await entries()).map((e) => [e.target, e.title].join()))).toEqual(
      new Set([`${n.id},Plan`, `${v.id},Tasks`]),
    );
    await api()("DELETE", `/api/trash/notes/${n.id}`);
    expect((await entries(`?target=${n.id}`)).map((e) => e.title)).toEqual([null, null, null]);
  });

  test("reviewed marks entries once, and the count follows", async () => {
    await api()("POST", "/api/notes", { body: "a" });
    await api()("POST", "/api/notes", { body: "b" });
    await api()("POST", "/api/notes", { body: "mine" }, "human");
    const count = async () =>
      (await api()("GET", "/api/activity/count?author=agent&reviewed=false")).count;
    expect(await count()).toBe(2);
    const [latest] = await entries("?author=agent");
    const { reviewed } = await api()("POST", "/api/activity/reviewed", { ids: [latest!.id] });
    expect(reviewed).toEqual([{ ...latest!, reviewed_at: expect.any(String) }]);
    expect(await count()).toBe(1);
    // A retry keeps when it was first reviewed, and isn't a write to the scratchpad.
    const again = await api()("POST", "/api/activity/reviewed", { ids: [latest!.id] });
    expect(again.reviewed).toEqual(reviewed);
    expect(await entries()).toHaveLength(3);
  });

  test("revert answers what it reverted, and what needs a hand with its diff", async () => {
    const a = await api()<Note>("POST", "/api/notes", { body: "# A\none" }, "human");
    const b = await api()<Note>("POST", "/api/notes", { body: "# B\none" }, "human");
    for (const { id, title } of [a, b])
      await api()("PATCH", `/api/notes/${id}`, { body: `# ${title}\ntwo` });
    await api()("PATCH", `/api/notes/${a.id}`, { body: "# A\nthree" }, "human");
    const ids = (await entries("?author=agent")).map((e) => e.id);
    const result = await api()<RevertResult>("POST", "/api/activity/revert", { ids });
    expect(result.reverted).toMatchObject([{ target: b.id, reviewed_at: expect.any(String) }]);
    expect(result.needs_hand).toMatchObject([
      {
        entry: { target: a.id, title: "A", reviewed_at: null },
        reason: "changedSince",
        message: expect.stringContaining("by hand"),
        changed: { author: "human" },
        diff: { diff: expect.stringContaining("-one\n+two") },
      },
    ]);
    // Undone by the human, whoever asked.
    expect((await entries(`?target=${b.id}`))[0]).toMatchObject({
      action: "note.edit",
      author: "human",
    });
  });

  test("an entry's change: a note's diff (in the trash too), a move's pages, a view's settings", async () => {
    const page = await api()<Note>("POST", "/api/notes", { title: "Page" });
    const n = await api()<Note>("POST", "/api/notes", { body: "one" }, "human");
    await api()("PATCH", `/api/notes/${n.id}`, { body: "two", parent_id: page.id });
    await api()("DELETE", `/api/notes/${n.id}`);
    const change = async (action: string, target: string) => {
      const found = (await entries(`?target=${target}`)).find((e) => e.action === action);
      return api()<ActivityChange>("GET", `/api/activity/${found!.id}`);
    };
    expect(await change("note.edit", n.id)).toMatchObject({
      entry: { action: "note.edit", target: n.id },
      diff: { note_id: n.id, diff: expect.stringContaining("-one\n+two") },
      move: { from: null, to: { id: page.id, title: "Page" } },
      view: null,
    });
    expect(await change("note.delete", n.id)).toMatchObject({ diff: null, move: null, view: null });

    const v = await api()<View>("POST", "/api/views", { name: "Tasks", query: "#todo" });
    const settings = { name: "Tasks", query: "#todo", layout: null, options: {} };
    await api()("PATCH", `/api/views/${v.id}`, { layout: "board" });
    const first = (await entries(`?target=${v.id}`))[0]!;
    await api()("PATCH", `/api/views/${v.id}`, { layout: "grid" }, "human");
    expect((await api()<ActivityChange>("GET", `/api/activity/${first.id}`)).view).toEqual({
      from: settings,
      to: { ...settings, layout: "board" },
    });
    expect((await change("view.update", v.id)).view).toEqual({
      from: { ...settings, layout: "board" },
      to: { ...settings, layout: "grid" },
    });
  });

  test("a share link's token is in none of it", async () => {
    const n = await api()<Note>("POST", "/api/notes", { body: "a" });
    const { share } = await api()<ShareResult>("POST", `/api/notes/${n.id}/share`);
    await api()("DELETE", `/api/notes/${n.id}/share`);
    const [unshared] = await entries();
    const result = await api()("POST", "/api/activity/revert", { ids: [unshared!.id] });
    const [now] = await api()<Share[]>("GET", "/api/shares");
    for (const token of [share.token, now!.token])
      expect(JSON.stringify([result, await entries()])).not.toContain(token);
  });

  test("refuses what isn't a list of known ids, and answers HTTP's way", async () => {
    for (const path of ["/api/activity/reviewed", "/api/activity/revert"]) {
      for (const body of [
        "{}",
        '{"ids":[]}',
        '{"ids":["1"]}',
        '{"ids":[0]}',
        '{"ids":[1.5]}',
        "[]",
      ])
        expect([path, body, (await send("POST", path, body)).data.error]).toEqual([
          path,
          body,
          "invalidBody",
        ]);
      expect((await send("POST", path, "{")).data.error).toBe("invalidJson");
      expect(await send("POST", path, '{"ids":[7]}')).toMatchObject({
        status: 404,
        data: { error: "activityNotFound" },
      });
      expect((await send("POST", path, "<ids/>", "application/xml")).status).toBe(415);
      const get = await send("GET", path);
      expect([get.status, get.headers.get("allow")]).toEqual([405, "POST"]);
    }
    for (const id of ["7", "x", "1.5"])
      expect(await send("GET", `/api/activity/${id}`)).toMatchObject({
        status: 404,
        data: { error: "activityNotFound" },
      });
    expect((await send("GET", "/api/activity/count?reviewed=maybe")).status).toBe(400);
  });
});
