import { describe, expect, test } from "bun:test";

import { fakeServer, fields, memoryStorage } from "@test/modules/offline/ui/fake-server";

import { EditorSession } from "@/modules/editor/ui/helpers/editor-session";
import { retag } from "@/modules/notes/ui/helpers/retag";
import { baseOf, fieldsOf, Outbox, type Pending } from "@/modules/offline/ui/helpers/outbox";
import { type SyncResult, Syncer } from "@/modules/offline/ui/helpers/sync";
import type { FullRevision, Note } from "@/shared/domain/domain";

function setup(initialMode: "read" | "write" = "read") {
  const server = fakeServer();
  const outbox = new Outbox(memoryStorage());
  const syncer = new Syncer(outbox, server.remote);
  const results: SyncResult[] = [];
  const chosen: string[] = [];
  let ids = 0;
  const session = new EditorSession({
    outbox,
    syncer,
    newId: () => `n${++ids}`,
    onSynced: (r) => void results.push(r),
    autosaveMs: 5,
    modes: { initial: () => initialMode, chosen: (m) => void chosen.push(m) },
  });
  /** A note the server already has, as the list would hand it over. */
  const seed = async (body: string) =>
    server.remote.create({ id: `s${++ids}`, ...fields({ body }) });
  return { server, outbox, session, results, chosen, seed, state: session.getSnapshot };
}

const settle = () => Bun.sleep(30);

describe("EditorSession", () => {
  test("an edit is saved once typing pauses, and the server's answer becomes the note", async () => {
    const { server, session, seed, state } = setup();
    const note = await seed("first");
    await session.open(async () => note);
    session.edit({ body: "first\nsecond" });
    expect(state().saveState).toBe("pending");
    await settle();
    expect(server.notes.get(note.id)?.body).toBe("first\nsecond");
    expect(state().saveState).toBe("saved");
    expect(state().current?.updated_at).toBe(server.notes.get(note.id)!.updated_at);
  });

  test("commit queues the edit synchronously, as beforeunload needs", async () => {
    const { outbox, session, seed } = setup();
    const note = await seed("draft");
    await session.open(async () => note);
    session.edit({ body: "draft, longer" });
    session.commit();
    expect(outbox.get(note.id)).toMatchObject({ op: "save", fields: { body: "draft, longer" } });
  });

  test("a new note gets its id when first queued; one left empty is never queued", async () => {
    const { outbox, session, server, state } = setup();
    session.create();
    session.edit({ body: "  " });
    session.commit();
    expect(outbox.all()).toEqual([]);
    expect(state().current).toBeNull();

    session.edit({ body: "hello" });
    session.commit();
    const id = state().current!.id;
    expect(outbox.get(id)).toMatchObject({ op: "save", base: null });
    await session.sync();
    expect(server.notes.get(id)?.body).toBe("hello");
  });

  test("typing on in a note that moved while an edit waited doesn't move it again", async () => {
    const { server, outbox, session, seed } = setup();
    const note = await seed("one");
    const [before, after] = [await seed("a page"), await seed("another page")];
    server.state.offline = true;
    outbox.save(note.id, { ...fieldsOf(note), body: "one, two" }, baseOf(note));
    server.notes.set(note.id, { ...server.notes.get(note.id)!, parent_id: before.id });
    await session.open(async () => server.notes.get(note.id)!);
    session.edit({ body: "one, two, three" });
    session.commit();
    server.notes.set(note.id, { ...server.notes.get(note.id)!, parent_id: after.id });
    server.notes.delete(before.id);
    server.state.offline = false;
    expect(await session.sync()).toEqual({ status: "done" });
    expect(server.notes.get(note.id)).toMatchObject({
      body: "one, two, three",
      parent_id: after.id,
    });
  });

  test("offline, the edit stays on this device and says so", async () => {
    const { server, session, seed, state, results } = setup();
    const note = await seed("a");
    await session.open(async () => note);
    server.state.offline = true;
    session.edit({ body: "b" });
    await settle();
    expect(state().saveState).toBe("local");
    expect(results.at(-1)).toEqual({ status: "offline", landed: false });

    server.state.offline = false;
    await session.sync();
    expect(state().saveState).toBe("saved");
    expect(server.notes.get(note.id)?.body).toBe("b");
  });

  test("a write elsewhere meanwhile is merged into the editor", async () => {
    const { server, session, seed, state } = setup();
    const note = await seed("one\ntwo\n");
    await session.open(async () => note);
    server.edit(note.id, { body: "zero\none\ntwo\n" });
    session.edit({ body: "one\ntwo\nthree\n" });
    await settle();
    expect(state().saveState).toBe("merged");
    expect(state().draft.body).toBe("zero\none\ntwo\nthree\n");
    expect(server.notes.get(note.id)?.body).toBe("zero\none\ntwo\nthree\n");
  });

  test("typing while a merged save is in flight is merged into its result", async () => {
    const { server, session, seed, state } = setup();
    const note = await seed("a\nb\nc\n");
    await session.open(async () => note);
    server.edit(note.id, { body: "top\na\nb\nc\n" });
    session.edit({ body: "a\nb\nc\nend\n" });
    session.commit();
    const sending = session.sync();
    session.edit({ body: "a\nB\nc\nend\n" });
    await sending;
    expect(state().draft.body).toBe("top\na\nB\nc\nend\n");
    expect(state().saveState).toBe("merged");
  });

  describe("receive", () => {
    test("a newer version from the server replaces the open note", async () => {
      const { server, session, seed, state } = setup();
      const note = await seed("old");
      await session.open(async () => note);
      server.edit(note.id, { body: "new" });
      session.receive(server.notes.get(note.id)!);
      expect(state().draft.body).toBe("new");
    });

    test("an answer older than what is shown is ignored", async () => {
      const { session, seed, state, server } = setup();
      const note = await seed("v1");
      await session.open(async () => note);
      session.edit({ body: "v2" });
      await settle();
      expect(server.notes.get(note.id)?.body).toBe("v2");
      session.receive(note);
      expect(state().draft.body).toBe("v2");
    });

    test("nothing replaces an edit not sent yet", async () => {
      const { server, session, seed, state } = setup();
      const note = await seed("mine");
      await session.open(async () => note);
      session.edit({ body: "mine, typing" });
      server.edit(note.id, { body: "theirs" });
      session.receive(server.notes.get(note.id)!);
      expect(state().draft.body).toBe("mine, typing");
      session.commit();
      session.receive(server.notes.get(note.id)!);
      expect(state().draft.body).toBe("mine, typing");
    });
  });

  test("an edit waiting in the outbox is what opening the note shows", async () => {
    const { server, outbox, session, seed, state } = setup();
    const note = await seed("server");
    outbox.save(note.id, fields({ body: "waiting" }), {
      ...fields({ body: "server" }),
      updated_at: note.updated_at,
    });
    server.state.offline = true;
    await session.open(async () => note);
    expect(state()).toMatchObject({ open: true, saveState: "local", draft: { body: "waiting" } });
  });

  describe("an edit a closed tab left to the open note", () => {
    const left = (note: Note, body: string): Pending => ({
      op: "save",
      id: note.id,
      seq: 1,
      fields: { ...fieldsOf(note), body },
      base: baseOf(note),
    });

    test("is shown and sent, and typing goes on from it", async () => {
      const { server, outbox, session, seed, state } = setup();
      const note = await seed("one\ntwo");
      await session.open(async () => note);
      const edit = left(note, "one\ntwo\nleft");
      expect(session.keeps(edit)).toBe(false);
      outbox.adopt([edit], session.keeps);
      session.showLeft(outbox.all());
      expect(state()).toMatchObject({ draft: { body: "one\ntwo\nleft" }, saveState: "local" });
      session.edit({ body: `${state().draft.body}\ntyped` });
      await settle();
      expect(server.notes.get(note.id)?.body).toBe("one\ntwo\nleft\ntyped");
    });

    test("is merged with what was saved here since", async () => {
      const { server, outbox, session, seed, state } = setup();
      const note = await seed("one\ntwo\nthree");
      await session.open(async () => note);
      session.edit({ body: "ONE\ntwo\nthree" });
      await settle();
      outbox.adopt([left(note, "one\ntwo\nTHREE")], session.keeps);
      session.showLeft(outbox.all());
      await session.sync();
      expect(server.notes.get(note.id)?.body).toBe("ONE\ntwo\nTHREE");
      expect(state().draft.body).toBe("ONE\ntwo\nTHREE");
    });

    test("to another note changes nothing of the open one, whose own edit is waiting", async () => {
      const { server, session, seed, state } = setup();
      const [note, other] = [await seed("a"), await seed("b")];
      await session.open(async () => note);
      server.state.offline = true;
      session.edit({ body: "ab" });
      await settle();
      const before = state();
      session.showLeft([left(other, "left")]);
      expect(state()).toBe(before);
    });

    test("waits while something typed isn't queued yet, and a deletion until the note closes", async () => {
      const { session, seed } = setup();
      const note = await seed("a");
      await session.open(async () => note);
      const deletion: Pending = { op: "delete", id: note.id, seq: 1 };
      expect(session.keeps(deletion)).toBe(true);
      session.edit({ body: "ab" });
      expect(session.keeps(left(note, "left"))).toBe(true);
      session.close();
      expect(session.keeps(left(note, "left"))).toBe(false);
      expect(session.keeps(deletion)).toBe(false);
    });
  });

  test("removing the open note closes the editor and deletes it", async () => {
    const { server, session, seed, state } = setup();
    const note = await seed("bye");
    await session.open(async () => note);
    session.edit({ body: "bye!" });
    session.remove();
    expect(state().open).toBe(false);
    await settle();
    expect(server.notes.has(note.id)).toBe(false);
  });

  test("a note deleted from a copy read before its last save from here is deleted all the same", async () => {
    const { server, session, seed } = setup();
    const note = await seed("bye");
    await session.open(async () => note);
    session.edit({ body: "bye, saved while the dialog asked" });
    await settle();
    session.remove(note);
    await settle();
    expect(server.notes.has(note.id)).toBe(false);
  });

  test("what comes in behind the dialog isn't what the person was deleting", async () => {
    const { server, session, seed } = setup();
    const note = await seed("bye");
    await session.open(async () => note);
    server.edit(note.id, { body: "bye, and a page more" });
    session.receive(server.notes.get(note.id)!);
    session.remove(note);
    await settle();
    expect(server.notes.get(note.id)?.body).toBe("bye, and a page more");
  });

  test("a note read again in a list, after its editor was closed, is deleted as the list has it", async () => {
    const { server, session, seed } = setup();
    const note = await seed("bye");
    await session.open(async () => note);
    session.close();
    server.edit(note.id, { body: "bye, and a page more" });
    session.remove(server.notes.get(note.id));
    await settle();
    expect(server.notes.has(note.id)).toBe(false);
  });

  test("a note opened while its delete waits has what was typed in it, and typing keeps that", async () => {
    const { server, session, seed } = setup();
    const note = await seed("first");
    await session.open(async () => note);
    server.state.offline = true;
    session.edit({ body: "first, typed" });
    session.remove();
    await settle();
    await session.open(async () => note);
    expect(session.getSnapshot().draft.body).toBe("first, typed");
    session.edit({ body: "first, typed, and more" });
    server.state.offline = false;
    await session.save();
    expect(server.notes.get(note.id)?.body).toBe("first, typed, and more");
  });

  test("a note made here, opened while its delete waits, keeps what someone else wrote", async () => {
    const { server, outbox, session } = setup();
    server.state.losesAnswer = true;
    session.create("A");
    session.edit({ body: "A" });
    await session.save();
    const { id } = session.getSnapshot().current!;
    server.state.offline = true;
    session.edit({ body: "B" });
    session.remove();
    await settle();
    expect(outbox.get(id)?.op).toBe("delete");
    server.edit(id, { body: "A, and theirs" });
    await session.open(async () => server.notes.get(id)!);
    session.edit({ body: `${session.getSnapshot().draft.body}, typed` });
    server.state.offline = false;
    await session.save();
    expect(server.notes.get(id)?.body).toBe("A, and theirs, typed");
  });

  test("text typed right before a delete that leaves the note isn't lost", async () => {
    const { server, session, seed } = setup();
    const note = await seed("first\n\nlast");
    await session.open(async () => note);
    session.edit({ body: "first\n\nlast, typed" });
    server.edit(note.id, { body: "first, changed\n\nlast" });
    session.remove();
    await settle();
    expect(server.notes.get(note.id)?.body).toBe("first, changed\n\nlast, typed");
  });

  test("history opens on what was just saved; restoring edits the note back", async () => {
    const { server, session, seed, state } = setup();
    const note: Note = await seed("now");
    await session.open(async () => note);
    session.edit({ body: "now, edited" });
    await session.toggleHistory();
    expect(server.notes.get(note.id)?.body).toBe("now, edited");
    expect(state().showHistory).toBe(true);

    const revision = { ...note, body: "before" } as unknown as FullRevision;
    session.restore(revision);
    expect(state()).toMatchObject({ showHistory: false, draft: { body: "before" } });
    await settle();
    expect(server.notes.get(note.id)?.body).toBe("before");
  });

  test("the snapshot is the same object until something changes", async () => {
    const { session, state } = setup();
    const before = state();
    expect(state()).toBe(before);
    session.create("x");
    expect(state()).not.toBe(before);
  });

  test("a subpage is created under its page; an edit keeps a note where it is", async () => {
    const { server, session, seed } = setup();
    const page = await seed("page");
    session.create("", page.id);
    session.edit({ body: "under the page" });
    await settle();
    const made = [...server.notes.values()].find((n) => n.body === "under the page");
    expect(made?.parent_id).toBe(page.id);

    // Moved by someone else meanwhile: the edit here doesn't move it back.
    await session.open(async () => server.notes.get(made!.id)!);
    server.edit(made!.id, { parent_id: null });
    session.edit({ body: "under the page, edited" });
    await settle();
    expect(server.notes.get(made!.id)).toMatchObject({
      body: "under the page, edited",
      parent_id: null,
    });
  });

  describe("retag (a board's move)", () => {
    test("a note not open goes through the outbox, keeping an edit already waiting", async () => {
      const { server, outbox, session, seed } = setup();
      const note = await seed("body");
      outbox.save(note.id, { ...fieldsOf(note), body: "body, edited offline" }, baseOf(note));
      retag(session, outbox, note, ["status:done"]);
      expect(outbox.get(note.id)).toMatchObject({
        fields: { body: "body, edited offline", tags: ["status:done"] },
      });
      await settle();
      expect(server.notes.get(note.id)).toMatchObject({
        body: "body, edited offline",
        tags: ["status:done"],
      });
    });

    test("the open note changes through its form, so its next save keeps the new tags", async () => {
      const { server, outbox, session, seed, state } = setup();
      const note = await seed("open");
      await session.open(async () => note);
      retag(session, outbox, note, ["status:doing"]);
      expect(state().draft.tags).toBe("status:doing");
      session.edit({ body: "open, typed after" });
      await settle();
      expect(server.notes.get(note.id)).toMatchObject({
        body: "open, typed after",
        tags: ["status:doing"],
      });
    });
  });

  describe("Read and Write", () => {
    test("an existing note opens in Read, a new one in Write", async () => {
      const { session, seed, state } = setup();
      await session.open(async () => seed("- [ ] a"));
      expect(state().mode).toBe("read");
      session.create();
      expect(state().mode).toBe("write");
    });

    test("the choice is kept, and the next note opens as this device last chose", async () => {
      const { session, seed, state, chosen } = setup("write");
      await session.open(async () => seed("text"));
      expect(state().mode).toBe("write");
      session.setMode("read");
      expect([state().mode, chosen]).toEqual(["read", ["read"]]);
    });

    test("a tick is an edit like typing: queued in the outbox, saved, one line changed", async () => {
      const { server, session, seed } = setup();
      const note = await seed("- [ ] a\n- [ ] b");
      await session.open(async () => note);
      session.edit({ body: "- [ ] a\n- [x] b" });
      session.commit();
      await session.sync();
      expect(server.notes.get(note.id)?.body).toBe("- [ ] a\n- [x] b");
    });

    test("counts the times the body is replaced from outside, not typing", async () => {
      const { server, session, seed, state } = setup();
      const note = await seed("first");
      await session.open(async () => note);
      const before = state().external;
      session.edit({ body: "typed" });
      expect(state().external).toBe(before);
      await settle();
      server.edit(note.id, { body: "from an agent" });
      session.receive(server.notes.get(note.id)!);
      expect([state().draft.body, state().external]).toEqual(["from an agent", before + 1]);
    });
  });

  test("closing or opening another note cancels an earlier open still in flight", async () => {
    const { session, seed, state } = setup();
    const first = await seed("first");
    const second = await seed("second");

    let resolveFirst!: (note: Note) => void;
    const pendingFirst = session.open(
      () =>
        new Promise<Note>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    await session.open(async () => second);
    expect(state().current?.id).toBe(second.id);

    resolveFirst(first);
    await pendingFirst;
    expect(state().current?.id).toBe(second.id);

    let resolveAgain!: (note: Note) => void;
    const pendingAgain = session.open(
      () =>
        new Promise<Note>((resolve) => {
          resolveAgain = resolve;
        }),
    );
    session.close();
    expect(state().open).toBe(false);

    resolveAgain(first);
    await pendingAgain;
    expect(state().open).toBe(false);
  });

  test("concurrent title conflict is surfaced, switchable, dismissible, and cleared on note switch", async () => {
    const { server, session, seed, state } = setup();
    const note = await seed("body");
    await session.open(async () => note);
    server.edit(note.id, { title: "Saved elsewhere title", author: "maria" });
    session.edit({ title: "My local title" });
    await settle();

    expect(state().draft.title).toBe("My local title");
    expect(state().titleConflict).toEqual({ title: "Saved elsewhere title", author: "maria" });

    session.applyOtherTitle();
    expect(state().draft.title).toBe("Saved elsewhere title");
    expect(state().titleConflict).toBeNull();
    await settle();
    expect(server.notes.get(note.id)?.title).toBe("Saved elsewhere title");

    // Dismissing clears the banner without changing the title.
    server.edit(note.id, { title: "Another rename" });
    session.edit({ title: "Keep mine" });
    await settle();
    expect(state().titleConflict).toEqual({ title: "Another rename", author: "maria" });
    session.dismissTitleConflict();
    expect(state().titleConflict).toBeNull();
  });

  test("fallback new copy updates the open session to the fresh note id", async () => {
    const { server, session, seed, state } = setup();
    const note = await seed("original");
    await session.open(async () => note);
    server.purge(note.id);
    session.edit({ body: "edited offline after purge" });
    await settle();

    expect(state().current?.id).not.toBe(note.id);
    expect(state().current?.body).toBe("edited offline after purge");
    expect(server.notes.get(state().current!.id)?.body).toBe("edited offline after purge");
  });
});
