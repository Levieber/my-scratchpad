import { describe, expect, spyOn, test } from "bun:test";

import {
  fakeServer,
  fields,
  memoryStorage,
  serverNote,
} from "@test/modules/offline/ui/fake-server";

import {
  baseOf,
  type Fields,
  fieldsOf,
  Outbox,
  type Pending,
} from "@/modules/offline/ui/helpers/outbox";
import { localNote } from "@/modules/offline/ui/helpers/pending";
import { mergeFields, type Outcome, Syncer } from "@/modules/offline/ui/helpers/sync";
import type { NoteInput } from "@/shared/domain/domain";
import { ApiError, Offline } from "@/shared/ui/helpers/api-error";
import { t } from "@/shared/ui/helpers/lang";

function setup() {
  const server = fakeServer();
  const outbox = new Outbox(memoryStorage());
  const syncer = new Syncer(outbox, server.remote);
  const outcomes: Outcome[] = [];
  syncer.onSettled((o) => void outcomes.push(o));
  return { server, outbox, syncer, outcomes };
}

describe("Outbox", () => {
  test("survives a reload", () => {
    const storage = memoryStorage();
    new Outbox(storage).save("n1", fields({ body: "typed offline" }), null);
    expect(new Outbox(storage).get("n1")).toMatchObject({
      op: "save",
      fields: { body: "typed offline" },
    });
  });

  // Kinds were retired while an edit may have waited on this device; dropping its kind would
  // send tags from before the migration that added `reference`, and take the tag off again.
  test("an edit queued with a kind comes back with it as the reference tag, in both sides", () => {
    const storage = memoryStorage();
    const legacy = (tags: string[], kind: string) => ({ title: "", body: "b", tags, kind });
    storage.setItem(
      "pad-outbox",
      JSON.stringify([
        {
          op: "save",
          id: "n1",
          seq: 4,
          fields: legacy(["seo"], "reference"),
          base: { ...legacy(["seo"], "reference"), updated_at: "t1" },
        },
        { op: "save", id: "n2", seq: 5, fields: legacy(["seo"], "note"), base: null },
      ]),
    );
    const outbox = new Outbox(storage);
    expect(outbox.get("n1")).toEqual({
      op: "save",
      id: "n1",
      seq: 4,
      fields: { title: "", body: "b", tags: ["seo", "reference"] },
      base: { title: "", body: "b", tags: ["seo", "reference"], updated_at: "t1" },
    });
    expect(outbox.get("n2")).toMatchObject({ fields: { tags: ["seo"] } });
    expect(outbox.get("n2")).not.toHaveProperty("fields.kind");
    outbox.save("n3", fields({ body: "next" }), null);
    expect(outbox.get("n3")).toMatchObject({ seq: 6 });
  });

  test("a later edit replaces the content but keeps the base it started from", () => {
    const outbox = new Outbox(null);
    const base = { ...fields({ body: "v1" }), updated_at: "t1" };
    outbox.save("n1", fields({ body: "v2" }), base);
    outbox.save("n1", fields({ body: "v3" }), { ...base, updated_at: "t2" });
    expect(outbox.get("n1")).toMatchObject({ fields: { body: "v3" }, base: { updated_at: "t1" } });
  });

  test("tells its listeners about each change until they unsubscribe", () => {
    const outbox = new Outbox(null);
    let heard = 0;
    const unsubscribe = outbox.subscribe(() => {
      heard++;
    });
    outbox.save("n1", fields({ body: "v1" }), null);
    outbox.delete("n1");
    expect(heard).toBe(2);
    unsubscribe();
    outbox.save("n1", fields({ body: "v2" }), null);
    expect(heard).toBe(2);
  });

  describe("settle", () => {
    const base = { ...fields({ body: "v1" }), updated_at: "t1" };
    const answer = (body: string) => serverNote({ id: "n1", body, updated_at: "t2" });

    test("an entry already gone is left alone, and nobody is told", () => {
      const outbox = new Outbox(null);
      outbox.save("n1", fields({ body: "v2" }), base);
      const sent = outbox.get("n1")!;
      outbox.settle(sent, answer("v2"), false);
      let heard = 0;
      outbox.subscribe(() => {
        heard++;
      });
      outbox.settle(sent, answer("v2"), false);
      expect(outbox.all()).toEqual([]);
      expect(heard).toBe(0);
    });

    test("a delete queued while a save was in flight stays queued", () => {
      const outbox = new Outbox(null);
      outbox.save("n1", fields({ body: "v2" }), base);
      const sent = outbox.get("n1")!;
      outbox.delete("n1");
      const queued = outbox.get("n1")!;
      outbox.settle(sent, answer("v2"), false);
      const { updated_at: version } = answer("v2");
      expect(outbox.get("n1")).toMatchObject({ op: "delete", seq: queued.seq, seen: { version } });
    });

    test("a save queued while a delete was in flight stays queued, with its own base", () => {
      const outbox = new Outbox(null);
      outbox.delete("n1");
      const sent = outbox.get("n1")!;
      outbox.save("n1", fields({ body: "back" }), base);
      const queued = outbox.get("n1");
      outbox.settle(sent, null, false);
      expect(outbox.get("n1")).toBe(queued);
      expect(queued).toMatchObject({ op: "save", base: { updated_at: "t1" } });
    });

    // The one save the Syncer settles with no note: a new note left empty, dropped unsent.
    test("a new note dropped as empty leaves the edit typed meanwhile still to be created", () => {
      const outbox = new Outbox(null);
      outbox.save("n1", fields({ body: "" }), null);
      const sent = outbox.get("n1")!;
      outbox.save("n1", fields({ body: "typed meanwhile" }), null);
      outbox.settle(sent, null, false);
      expect(outbox.get("n1")).toMatchObject({ fields: { body: "typed meanwhile" }, base: null });
    });
  });
});

describe("fieldsOf", () => {
  test("keeps parent_id when it is a page or null, and leaves it out when undefined", () => {
    expect(fieldsOf({ ...fields(), parent_id: "page-1" })).toHaveProperty("parent_id", "page-1");
    expect(fieldsOf({ ...fields(), parent_id: null })).toHaveProperty("parent_id", null);
    // Absent, or set to undefined by a spread: either way the edit leaves the note where it is.
    const unset = { ...fields(), parent_id: undefined } as unknown as Fields;
    expect(fieldsOf(unset)).not.toHaveProperty("parent_id");
    expect(fieldsOf(fields())).toEqual(fields());
  });
});

describe("Syncer", () => {
  test("a note made offline is created with its own id once back online", async () => {
    const { server, outbox, syncer } = setup();
    server.state.offline = true;
    outbox.save("offline-1", fields({ body: "made on the train" }), null);
    outbox.save("offline-1", fields({ body: "made on the train, edited" }), null);
    expect(await syncer.run()).toEqual({ status: "offline", landed: false });
    expect(outbox.all()).toHaveLength(1);

    server.state.offline = false;
    expect(await syncer.run()).toEqual({ status: "done" });
    expect(server.notes.get("offline-1")?.body).toBe("made on the train, edited");
    expect(server.state.calls).toEqual(["create"]);
    expect(outbox.all()).toEqual([]);
  });

  test("a run that stops offline says whether the server took an entry before", async () => {
    const { server, outbox, syncer } = setup();
    const { create } = server.remote;
    server.remote.create = async (note) => {
      const made = await create(note);
      server.state.offline = true;
      return made;
    };
    outbox.save("lands-one", fields({ body: "lands" }), null);
    outbox.save("waits-one", fields({ body: "waits" }), null);
    expect(await syncer.run()).toEqual({ status: "offline", landed: true });
    expect(await syncer.run()).toEqual({ status: "offline", landed: false });
  });

  test("so does one asked for again while it ran, whose second pass is what stops", async () => {
    const { server, outbox, syncer } = setup();
    const { create } = server.remote;
    server.remote.create = async (note) => {
      const made = await create(note);
      outbox.save("typed-since", fields({ body: "typed since" }), null);
      void syncer.run();
      server.state.offline = true;
      return made;
    };
    outbox.save("lands-one", fields({ body: "lands" }), null);
    expect(await syncer.run()).toEqual({ status: "offline", landed: true });
  });

  test("a create whose answer was lost is not made twice, even with an edit typed since", async () => {
    const { server, outbox, syncer } = setup();
    server.state.losesAnswer = true;
    outbox.save("dup-note", fields({ body: "first try", tags: ["Work"] }), null);
    expect(await syncer.run()).toEqual({ status: "offline", landed: false });
    // The server fills in what a note leaves out, so its copy isn't letter for letter what was sent.
    server.edit("dup-note", { title: "first try", tags: ["work"] });

    outbox.save("dup-note", fields({ body: "retry, newer" }), null);
    expect(await syncer.run()).toEqual({ status: "done" });
    expect([...server.notes.values()].map((n) => n.body)).toEqual(["retry, newer"]);
  });

  test("an update whose answer was lost doesn't conflict with an edit typed since", async () => {
    const { server, outbox, syncer, outcomes } = setup();
    const note = await server.remote.create({ id: "lost-update", body: "# start\n- step 1" });
    server.state.losesNext = true;
    outbox.save(note.id, fields({ body: "# draft\n- step 1" }), baseOf(note));
    expect(await syncer.run()).toEqual({ status: "offline", landed: false });

    outbox.save(note.id, fields({ body: "# build log\n- step 1" }), baseOf(note));
    expect(await syncer.run()).toEqual({ status: "done" });
    expect(server.notes.get(note.id)?.body).toBe("# build log\n- step 1");
    expect(outcomes.map((o) => ({ merged: o.merged, conflict: o.conflict }))).toEqual([
      { merged: false, conflict: false },
    ]);
  });

  test("a new note whose id another note has is saved under one of its own", async () => {
    const { server, outbox, syncer, outcomes } = setup();
    await server.remote.create({ id: "same-id-1", body: "theirs" });
    await server.remote.create({ id: "same-id-2", body: "theirs, in the trash" });
    await server.remote.delete("same-id-2");
    outbox.save("same-id-1", fields({ body: "mine" }), null);
    outbox.save("same-id-2", fields({ body: "mine too" }), null);

    expect(await syncer.run()).toEqual({ status: "done" });
    expect(server.notes.get("same-id-1")?.body).toBe("theirs");
    expect(server.trash.get("same-id-2")?.body).toBe("theirs, in the trash");
    expect(outcomes.map((o) => o.note?.body)).toEqual(["mine", "mine too"]);
    expect(server.notes.size).toBe(3);
  });

  test("a create whose answer was lost doesn't write over what an agent added since", async () => {
    const { server, outbox, syncer } = setup();
    server.state.losesAnswer = true;
    outbox.save("lost-note", fields({ body: "plan" }), null);
    await syncer.run();
    server.edit("lost-note", { body: "plan\n- by the agent" });
    outbox.save("lost-note", fields({ body: "plan, longer" }), null);

    await syncer.run();
    expect([...server.notes.values()].map((n) => n.body)).toEqual([
      "plan\n- by the agent",
      "plan, longer",
    ]);
  });

  test("a create that may have got through is known for ours after the tab reopens", async () => {
    const server = fakeServer();
    const storage = memoryStorage();
    const before = new Outbox(storage);
    before.save("reopened", fields({ body: "typed" }), null);
    server.state.losesAnswer = true;
    await new Syncer(before, server.remote).run();

    const after = new Outbox(storage);
    after.save("reopened", fields({ body: "typed, and more" }), null);
    await new Syncer(after, server.remote).run();
    expect([...server.notes.values()].map((n) => n.body)).toEqual(["typed, and more"]);
  });

  test("a subpage follows its page to the id that was free, not to the note that had the first", async () => {
    const { server, outbox, syncer, outcomes } = setup();
    await server.remote.create({ id: "page-id-1", body: "someone else's page" });
    outbox.save("page-id-1", fields({ body: "my page" }), null);
    outbox.save("child-id", { ...fields({ body: "under it" }), parent_id: "page-id-1" }, null);

    expect(await syncer.run()).toEqual({ status: "done" });
    const page = outcomes[0]!.note!;
    expect(page.id).not.toBe("page-id-1");
    expect(server.notes.get("child-id")?.parent_id).toBe(page.id);
  });

  test("a note deleted before it was ever sent asks nothing of the note with its id", async () => {
    const { server, outbox, syncer } = setup();
    await server.remote.create({ id: "same-id-1", body: "theirs" });
    outbox.save("same-id-1", fields({ body: "mine" }), null);
    outbox.delete("same-id-1");
    await syncer.run();
    expect(server.notes.get("same-id-1")?.body).toBe("theirs");
  });

  test("a note deleted while it is being saved under another id is the one deleted", async () => {
    const { server, outbox, syncer } = setup();
    await server.remote.create({ id: "same-id-1", body: "theirs" });
    outbox.save("same-id-1", fields({ body: "mine" }), null);
    const { create } = server.remote;
    server.remote.create = async (input) => {
      const note = await create(input);
      outbox.delete("same-id-1");
      return note;
    };
    await syncer.run();
    await syncer.run();
    expect([...server.notes.values()].map((n) => n.body)).toEqual(["theirs"]);
    expect([...server.trash.values()].map((n) => n.body)).toEqual(["mine"]);
  });

  test("a delete after an unanswered create takes only the note that create made", async () => {
    const { server, outbox, syncer } = setup();
    server.state.losesAnswer = true;
    outbox.save("mine-lost", fields({ body: "mine" }), null);
    await syncer.run();
    outbox.delete("mine-lost");
    await syncer.run();
    await server.remote.create({ id: "same-id-1", body: "theirs" });
    server.state.offline = true;
    outbox.save("same-id-1", fields({ body: "mine too" }), null);
    await syncer.run();
    outbox.delete("same-id-1");

    server.state.offline = false;
    expect(await syncer.run()).toEqual({ status: "done" });
    expect([...server.notes.values()].map((n) => n.body)).toEqual(["theirs"]);
    expect([...server.trash.keys()]).toEqual(["mine-lost"]);
    expect(outbox.all()).toEqual([]);
  });

  test("a delete asked for while the create is answered takes what that create made, and no more", async () => {
    const { server, outbox, syncer } = setup();
    outbox.save("answered", fields({ body: "mine" }), null);
    const { create } = server.remote;
    server.remote.create = async (input) => {
      const note = await create(input);
      outbox.delete("answered");
      return note;
    };
    await syncer.run();
    await syncer.run();
    expect(server.notes.size).toBe(0);
  });

  describe("a delete", () => {
    const deleting = async (edit?: string) => {
      const s = setup();
      const note = await s.server.remote.create({ id: "note-0001", ...fields({ body: "seen" }) });
      if (edit) s.outbox.save(note.id, fields({ body: edit }), baseOf(note));
      s.outbox.delete(note.id, baseOf(note));
      return { ...s, note, there: () => s.server.notes.get(note.id)?.body };
    };

    test("leaves a note that someone changed since it was read, and says what it is now", async () => {
      for (const edit of [undefined, "seen, and typed here"]) {
        const { server, outbox, syncer, outcomes, there } = await deleting(edit);
        server.edit("note-0001", { body: "seen, and a page more" });
        expect(await syncer.run()).toEqual({ status: "done" });
        expect(outcomes.find((o) => o.sent.op === "delete")).toMatchObject({
          note: { body: "seen, and a page more" },
        });
        // What was typed and not sent yet is an edit again.
        expect(there()).toContain("and a page more");
        if (edit) expect(there()).toContain("and typed here");
        expect(outbox.all()).toEqual([]);
      }
    });

    test("takes one that was only saved again or moved", async () => {
      const { server, syncer, outcomes, there } = await deleting();
      server.edit("note-0001", { parent_id: "another-page" });
      await syncer.run();
      expect(there()).toBeUndefined();
      expect(outcomes.at(-1)?.note).toBeNull();
    });

    test("takes one whose last save from here got through without an answer", async () => {
      const { server, syncer, there } = await deleting("typed here");
      server.edit("note-0001", { body: "typed here" });
      await syncer.run();
      expect(there()).toBeUndefined();
    });

    test("takes one that holds an earlier save from here, which got no answer either", async () => {
      const { server, outbox, syncer } = setup();
      const note = await server.remote.create({ id: "note-0001", ...fields({ body: "seen" }) });
      const { update } = server.remote;
      server.remote.update = async (...args) => {
        await update(...args);
        throw new Offline();
      };
      outbox.save(note.id, fields({ body: "typed" }), baseOf(note));
      await syncer.run();
      outbox.save(note.id, fields({ body: "typed on" }), baseOf(note));
      outbox.delete(note.id, baseOf(note));
      await syncer.run();
      expect(server.notes.size).toBe(0);
    });

    test("asked for again after reading what changed takes that too", async () => {
      const { server, outbox, syncer, note, there } = await deleting();
      server.edit(note.id, { body: "changed" });
      outbox.delete(note.id, baseOf(server.notes.get(note.id)!));
      await syncer.run();
      expect(there()).toBeUndefined();
    });

    test("taken back leaves the note as it was, with what was typed in it", async () => {
      for (const edit of [undefined, "seen, and typed here"])
        for (const when of ["waiting", "unanswered", "done"]) {
          const { server, outbox, syncer, note, there } = await deleting(edit);
          if (when === "unanswered") server.state.losesNext = true;
          if (when !== "waiting") await syncer.run();
          expect(server.trash.size).toBe(when === "waiting" ? 0 : 1);
          outbox.undelete(note);
          server.state.offline = true;
          await syncer.run();
          server.state.offline = false;
          await syncer.run();
          expect(there()).toBe(edit ?? "seen");
          expect(outbox.all()).toEqual([]);
        }
    });

    test("taken back, a note made here is made after all, and once", async () => {
      for (const made of ["never sent", "offline", "unanswered"])
        for (const gone of ["waiting", "unanswered", "done"]) {
          const { server, outbox, syncer } = setup();
          const note = localNote("note-0001", fields({ body: "typed" }));
          outbox.save(note.id, fields({ body: "typed" }), null);
          server.state.offline = made === "offline";
          server.state.losesNext = made === "unanswered";
          if (made !== "never sent") await syncer.run();
          server.state.offline = false;
          outbox.delete(note.id, baseOf(note));
          server.state.losesNext = gone === "unanswered" && made === "unanswered";
          if (gone !== "waiting") await syncer.run();
          server.state.losesNext = false;
          outbox.undelete(note);
          await syncer.run();
          expect([...server.notes.values()].map((n) => [n.id, n.body])).toEqual([
            ["note-0001", "typed"],
          ]);
        }
    });

    test("taken back brings nothing of an earlier delete", async () => {
      const { server, outbox, syncer, note, there } = await deleting("an old draft");
      await syncer.run();
      await server.remote.restore(note.id);
      server.edit(note.id, { body: "rewritten" });
      const now = server.notes.get(note.id)!;
      outbox.delete(note.id, baseOf(now));
      await syncer.run();
      outbox.undelete(now);
      await syncer.run();
      expect(there()).toBe("rewritten");
    });

    test("taken back, a page made here comes before the notes under it", async () => {
      const { server, outbox, syncer } = setup();
      const page = localNote("page-0001", fields({ body: "a page" }));
      outbox.save("page-0001", fields({ body: "a page" }), null);
      outbox.save("note-0001", fields({ body: "under it", parent_id: "page-0001" }), null);
      outbox.delete(page.id, baseOf(page));
      outbox.undelete(page);
      await syncer.run();
      expect(server.notes.get("note-0001")?.parent_id).toBe("page-0001");
    });

    test("taken back, a page leaves the trash before a note moves under it", async () => {
      const { server, outbox, syncer } = setup();
      const page = await server.remote.create({ id: "page-0001", ...fields({ body: "a page" }) });
      const note = await server.remote.create({ id: "note-0001", ...fields({ body: "seen" }) });
      outbox.delete(page.id, baseOf(page));
      await syncer.run();
      outbox.save(note.id, { ...fieldsOf(note), body: "typed" }, baseOf(note));
      outbox.undelete(page);
      outbox.save(note.id, { ...fieldsOf(note), body: "typed", parent_id: page.id }, baseOf(note));
      await syncer.run();
      expect(server.notes.get(note.id)?.parent_id).toBe(page.id);
    });

    test("asked for again while it is being taken back still deletes", async () => {
      const { server, outbox, syncer } = setup();
      const note = localNote("note-0001", fields({ body: "typed" }));
      outbox.save(note.id, fields({ body: "typed" }), null);
      outbox.delete(note.id, baseOf(note));
      outbox.undelete(note);
      const { restore } = server.remote;
      server.remote.restore = (id) => {
        outbox.delete(note.id, baseOf(note));
        return restore(id);
      };
      await syncer.run();
      await syncer.run();
      expect(server.notes.size).toBe(0);
      expect(outbox.all()).toEqual([]);
    });

    test("that leaves the note gives back its text under the id its page was saved with", async () => {
      const { server, outbox, syncer } = setup();
      await server.remote.create({ id: "page-0001", ...fields({ body: "another's" }) });
      const note = await server.remote.create({ id: "note-0001", ...fields({ body: "seen" }) });
      outbox.save("page-0001", fields({ body: "a page" }), null);
      const typed = { ...fieldsOf(note), body: "seen\n\ntyped", parent_id: "page-0001" };
      outbox.save(note.id, typed, baseOf(note));
      outbox.delete(note.id);
      server.edit(note.id, { body: "theirs\n\nseen" });
      await syncer.run();
      const page = [...server.notes.values()].find((n) => n.body === "a page")!;
      expect(page.id).not.toBe("page-0001");
      expect(server.notes.get(note.id)?.parent_id).toBe(page.id);
    });

    test("queued before it held what was seen goes as it did", async () => {
      const { server, outbox, syncer, note, there } = await deleting();
      outbox.delete(note.id);
      const { seen: _, ...old } = outbox.get(note.id) as Pending & { op: "delete" };
      const storage = memoryStorage();
      storage.setItem("pad-outbox", JSON.stringify([old]));
      server.edit("note-0001", { body: "changed" });
      await new Syncer(new Outbox(storage), server.remote).run();
      await syncer.run();
      expect(there()).toBeUndefined();
    });

    test("asked for while a save is on its way goes by what that save made", async () => {
      for (const [since, left] of [
        [undefined, undefined],
        ["someone's", "someone's"],
      ]) {
        const { server, outbox } = setup();
        const note = await server.remote.create({ id: "note-0001", ...fields({ body: "seen" }) });
        outbox.save(note.id, fields({ body: "typed" }), baseOf(note));
        const update: typeof server.remote.update = async (...args) => {
          const saved = await server.remote.update(...args);
          outbox.delete(note.id, baseOf(note));
          return saved;
        };
        const syncer = new Syncer(outbox, { ...server.remote, update });
        await syncer.run();
        if (since) server.edit(note.id, { body: since });
        await syncer.run();
        expect(server.notes.get(note.id)?.body).toBe(left);
      }
    });
  });

  test("gives up on ids that keep repeating, and the note stays here to be sent", async () => {
    const { server, outbox } = setup();
    const logged = spyOn(console, "error").mockImplementation(() => {});
    await server.remote.create({ id: "same-id-1", body: "theirs" });
    outbox.save("same-id-1", fields({ body: "mine" }), null);
    const result = await new Syncer(outbox, server.remote, () => "same-id-1").run();
    logged.mockRestore();
    expect(result.status).toBe("error");
    expect(server.notes.get("same-id-1")?.body).toBe("theirs");
    expect(outbox.all()).toHaveLength(1);
  });

  test("an edit made offline merges with an agent's append instead of overwriting it", async () => {
    const { server, outbox, syncer, outcomes } = setup();
    const note = await server.remote.create({ id: "log-note", body: "# Log\n- step 1" });
    server.state.offline = true;
    outbox.save("log-note", fields({ body: "# Build log\n- step 1" }), baseOf(note));
    server.edit("log-note", { body: "# Log\n- step 1\n- step 2 (agent)" });

    server.state.offline = false;
    await syncer.run();
    expect(server.notes.get("log-note")?.body).toBe("# Build log\n- step 1\n- step 2 (agent)");
    expect(outcomes.at(-1)).toMatchObject({ merged: true, conflict: false });
  });

  test("edits to the same line keep both, marked as a conflict", async () => {
    const { server, outbox, syncer, outcomes } = setup();
    const note = await server.remote.create({ id: "same-line", body: "status: draft" });
    outbox.save("same-line", fields({ body: "status: done" }), baseOf(note));
    server.edit("same-line", { body: "status: blocked" });
    await syncer.run();
    expect(server.notes.get("same-line")?.body).toContain("status: done\n=======\nstatus: blocked");
    expect(outcomes.at(-1)?.conflict).toBe(true);
  });

  test("a note soft-deleted elsewhere while edited here restores and merges instead of deadlocking", async () => {
    const { server, outbox, syncer, outcomes } = setup();
    const note = await server.remote.create({ id: "gone-note", body: "line 1\nline 2" });
    outbox.save("gone-note", fields({ body: "line 1!\nline 2" }), baseOf(note));
    server.edit("gone-note", { body: "line 1\nline 2\nfrom before delete" });
    await server.remote.delete("gone-note");
    expect(server.trash.has("gone-note")).toBe(true);

    expect(await syncer.run()).toEqual({ status: "done" });
    expect(outbox.all()).toEqual([]);
    expect(server.trash.has("gone-note")).toBe(false);
    expect(server.notes.get("gone-note")?.body).toBe("line 1!\nline 2\nfrom before delete");
    expect(outcomes.at(-1)?.note?.id).toBe("gone-note");
  });

  test("when restoring a deleted note fails (404 purged or 403 forbidden), saves as a new copy with a fresh id", async () => {
    const { server, outbox, syncer, outcomes } = setup();
    const purged = await server.remote.create({ id: "purged-note", body: "v1" });
    outbox.save("purged-note", fields({ body: "v2 offline" }), baseOf(purged));
    server.purge("purged-note");

    expect(await syncer.run()).toEqual({ status: "done" });
    expect(outbox.all()).toEqual([]);
    const copy = outcomes.at(-1)?.note;
    expect(copy).not.toBeNull();
    expect(copy!.id).not.toBe("purged-note");
    expect(copy!.body).toBe("v2 offline");
    expect(server.notes.get(copy!.id)?.body).toBe("v2 offline");

    const page = await server.remote.create({ id: "shared-space", body: "space" });
    const shared = await server.remote.create({
      id: "revoked-note",
      body: "s1",
      parent_id: page.id,
    });
    outbox.save(
      "revoked-note",
      { ...fields({ body: "s2 offline" }), parent_id: page.id },
      baseOf(shared),
    );
    await server.remote.delete("revoked-note");
    server.forbidRestore("revoked-note");
    server.forbidParent(page.id);

    expect(await syncer.run()).toEqual({ status: "done" });
    expect(outbox.all()).toEqual([]);
    const copy2 = outcomes.at(-1)?.note;
    expect(copy2).not.toBeNull();
    expect(copy2!.id).not.toBe("revoked-note");
    expect(copy2!.body).toBe("s2 offline");
    expect(copy2!.parent_id).toBeNull();
  });

  test("deletes are queued too, and a note already gone is fine", async () => {
    const { server, outbox, syncer } = setup();
    await server.remote.create({ id: "del-note1", body: "x" });
    outbox.delete("del-note1");
    outbox.delete("never-existed");
    expect(await syncer.run()).toEqual({ status: "done" });
    expect(server.notes.size).toBe(0);
  });

  test("a new note cleared before it synced is never created", async () => {
    const { server, outbox, syncer } = setup();
    outbox.save("empty-note", fields({ body: "" }), null);
    await syncer.run();
    expect(server.state.calls).toEqual([]);
    expect(outbox.all()).toEqual([]);
  });

  test("an edit typed while the previous one was in flight is based on the server's answer", async () => {
    const { server, outbox, syncer } = setup();
    const note = await server.remote.create({ id: "busy-note", body: "a" });
    outbox.save("busy-note", fields({ body: "a\nb" }), baseOf(note));
    const update = server.remote.update;
    let typed = false;
    server.remote.update = async (...args) => {
      const result = await update(...args);
      // The person keeps typing while the request is out.
      if (!typed) {
        typed = true;
        outbox.save("busy-note", fields({ body: "a\nb\nc" }), null);
      }
      return result;
    };
    await syncer.run();
    await syncer.run();
    expect(server.notes.get("busy-note")?.body).toBe("a\nb\nc");
    expect(outbox.all()).toEqual([]);
  });

  test("after a merge, an edit typed meanwhile is merged again rather than dropping theirs", async () => {
    const { server, outbox, syncer } = setup();
    const note = await server.remote.create({ id: "race-note", body: "one\ntwo" });
    outbox.save("race-note", fields({ body: "ONE\ntwo" }), baseOf(note));
    server.edit("race-note", { body: "one\ntwo\nthree (agent)" });
    const update = server.remote.update;
    let typed = false;
    server.remote.update = async (...args) => {
      const result = await update(...args);
      if (!typed) {
        typed = true;
        outbox.save("race-note", fields({ body: "ONE\ntwo!" }), null);
      }
      return result;
    };
    await syncer.run();
    await syncer.run();
    expect(server.notes.get("race-note")?.body).toBe("ONE\ntwo!\nthree (agent)");
  });

  test("only one run at a time; a run asked for during one follows it", async () => {
    const { server, outbox, syncer } = setup();
    outbox.save("first-note", fields({ body: "1" }), null);
    const a = syncer.run();
    outbox.save("second-note", fields({ body: "2" }), null);
    const b = syncer.run();
    expect(a).toBe(b);
    await a;
    expect([...server.notes.keys()].toSorted()).toEqual(["first-note", "second-note"]);
  });
});

describe("Syncer and pages", () => {
  test("a move is sent; an edit that didn't move the note doesn't send its parent", async () => {
    const { server, outbox, syncer } = setup();
    const page = await server.remote.create({ id: "page-0001", ...fields({ body: "page" }) });
    const note = await server.remote.create({ id: "note-0001", ...fields({ body: "note" }) });
    server.sent.length = 0;
    outbox.save(note.id, { ...fields({ body: "note" }), parent_id: page.id }, baseOf(note));
    await syncer.run();
    const moved = server.notes.get(note.id)!;
    outbox.save(
      note.id,
      { ...fields({ body: "note, edited" }), parent_id: page.id },
      baseOf(moved),
    );
    await syncer.run();
    expect(server.sent).toEqual([
      expect.objectContaining({ parent_id: page.id }),
      expect.not.objectContaining({ parent_id: expect.anything() }),
    ]);
  });

  test("an edit to a note whose page was deleted meanwhile still saves", async () => {
    const { server, outbox, syncer } = setup();
    const page = await server.remote.create({ id: "page-0002", ...fields({ body: "page" }) });
    const note = await server.remote.create({
      id: "note-0002",
      ...fields({ body: "under" }),
      parent_id: page.id,
    });
    outbox.save(
      note.id,
      { ...fields({ body: "under, edited" }), parent_id: page.id },
      baseOf(note),
    );
    server.notes.delete(page.id);
    expect(await syncer.run()).toEqual({ status: "done" });
    expect(server.notes.get(note.id)?.body).toBe("under, edited");
  });

  test("a subpage made offline under a page deleted before it synced lands at the top", async () => {
    const { server, outbox, syncer } = setup();
    outbox.save("sub-00001", { ...fields({ body: "subpage" }), parent_id: "gone-0001" }, null);
    expect(await syncer.run()).toEqual({ status: "done" });
    expect(server.notes.get("sub-00001")).toMatchObject({ body: "subpage", parent_id: null });
  });

  test("typed while a save is out, in a note whose page goes or comes meanwhile, moves nothing", async () => {
    // A page in the trash leaves its notes at the top, each at the version it had.
    for (const [before, after] of [
      ["page-0001", null],
      [null, "page-0001"],
    ] as const) {
      const { server, outbox } = setup();
      const page = await server.remote.create({ id: "page-0001" });
      const note = await server.remote.create({ id: "note-0001", parent_id: before });
      outbox.save(note.id, { ...fieldsOf(note), body: "one" }, baseOf(note));
      if (!after) server.notes.delete(page.id);
      server.notes.set(note.id, { ...note, parent_id: after });
      const update: typeof server.remote.update = async (...args) => {
        const saved = await server.remote.update(...args);
        if (args[1].body === "one")
          outbox.save(note.id, { ...fieldsOf(note), body: "one, two" }, baseOf(note));
        return saved;
      };
      const syncer = new Syncer(outbox, { ...server.remote, update });
      await syncer.run();
      expect(await syncer.run()).toEqual({ status: "done" });
      expect(server.notes.get(note.id)).toMatchObject({ body: "one, two", parent_id: after });
    }
  });

  test("typed while a create ends in a merge, moves nothing either", async () => {
    const { server, outbox } = setup();
    for (const id of ["page-0001", "page-0002", "page-0003"]) await server.remote.create({ id });
    const under = (body: string) => ({ ...fields({ body }), parent_id: "page-0001" });
    const move = (parent_id: string) => server.edit("note-0001", { parent_id });
    server.state.losesAnswer = true;
    outbox.save("note-0001", under("one"), null);
    let sends = 0;
    const update: typeof server.remote.update = async (...args) => {
      // Moved elsewhere just before the first, which is then refused and merged.
      if (++sends === 1) move("page-0002");
      const saved = await server.remote.update(...args);
      if (sends === 2) outbox.save("note-0001", under("one, two"), null);
      return saved;
    };
    const syncer = new Syncer(outbox, { ...server.remote, update });
    await syncer.run();
    await syncer.run();
    move("page-0003");
    await syncer.run();
    expect(outbox.all()).toEqual([]);
    expect(server.notes.get("note-0001")).toMatchObject({
      body: "one, two",
      parent_id: "page-0003",
    });
  });

  test("text whose page is refused is saved where the note is, one stuck in this browser too", async () => {
    for (const elsewhere of [false, true]) {
      const { server, outbox, syncer } = setup();
      const note = await server.remote.create({ id: "note-0001", body: "one\n\nlast" });
      const typed = { ...fieldsOf(note), body: "one\n\nlast, two", parent_id: "gone-0001" };
      outbox.save(note.id, typed, baseOf(note));
      if (elsewhere) server.edit(note.id, { body: "one, theirs\n\nlast" });
      expect(await syncer.run()).toEqual({ status: "done" });
      expect(server.notes.get(note.id)).toMatchObject({
        body: elsewhere ? "one, theirs\n\nlast, two" : "one\n\nlast, two",
        parent_id: null,
      });
    }
  });

  test("a move asked for while an edit waits goes with it", async () => {
    const { server, outbox, syncer } = setup();
    for (const id of ["page-0001", "page-0002"]) await server.remote.create({ id });
    const note = await server.remote.create({ id: "note-0001", parent_id: "page-0001" });
    outbox.save(note.id, { ...fieldsOf(note), body: "typed" }, baseOf(note));
    outbox.save(
      note.id,
      { ...fieldsOf(note), body: "typed", parent_id: "page-0002" },
      baseOf(note),
    );
    await syncer.run();
    expect(server.notes.get(note.id)).toMatchObject({ body: "typed", parent_id: "page-0002" });
  });

  test("what was typed while such a subpage was being saved is saved too, at the top", async () => {
    const { server, outbox } = setup();
    const under = (body: string) => ({ ...fields({ body }), parent_id: "gone-0001" });
    const create = async (input: NoteInput) => {
      const note = await server.remote.create(input);
      outbox.save("sub-00001", under("first, second"), null);
      return note;
    };
    outbox.save("sub-00001", under("first"), null);
    const syncer = new Syncer(outbox, { ...server.remote, create });
    expect(await syncer.run()).toEqual({ status: "done" });
    expect(await syncer.run()).toEqual({ status: "done" });
    expect(server.notes.get("sub-00001")).toMatchObject({ body: "first, second", parent_id: null });
  });
});

describe("mergeFields", () => {
  test("the side that changed a field wins it", () => {
    const base = fields({ title: "T", tags: ["a"], body: "x" });
    const { fields: merged } = mergeFields(
      base,
      { ...base, title: "Mine" },
      { ...base, tags: ["a", "b"] },
    );
    expect(merged).toEqual(fields({ title: "Mine", tags: ["a", "b"], body: "x" }));
  });

  test("merges concurrent plain tags and disjoint properties without dropping either side", () => {
    const base = fields({ tags: ["work", "status:todo"] });
    const { fields: merged } = mergeFields(
      base,
      { ...base, tags: ["work", "urgent", "status:doing"] },
      { ...base, tags: ["work", "europe", "status:todo", "due:2026-05-01"] },
    );
    expect(merged.tags).toEqual(["work", "urgent", "status:doing", "europe", "due:2026-05-01"]);
  });

  test("same-property concurrent edits keep mine without duplicating the property prefix", () => {
    const base = fields({ tags: ["status:todo"] });
    const { fields: merged } = mergeFields(
      base,
      { ...base, tags: ["status:done"] },
      { ...base, tags: ["status:blocked"] },
    );
    expect(merged.tags).toEqual(["status:done"]);
  });

  test("concurrent title edits keep mine and report the competing title", () => {
    const base = fields({ title: "Original" });
    const result = mergeFields(
      base,
      { ...base, title: "Portugal 2026" },
      { ...base, title: "Lisbon & Porto Trip", author: "maria" },
    );
    expect(result.fields.title).toBe("Portugal 2026");
    expect(result).toMatchObject({
      titleConflict: { title: "Lisbon & Porto Trip", author: "maria" },
    });
  });

  test("body conflicts tag the closing marker with theirs.author when present", () => {
    const base = fields({ body: "Meet at 09:00" });
    const result = mergeFields(
      base,
      { ...base, body: "Meet at 10:00" },
      { ...base, body: "Meet at 11:30", author: "maria" },
    );
    expect(result.conflict).toBe(true);
    expect(result.fields.body).toContain(">>>>>>> saved elsewhere (maria)");
  });
});

test("a save the browser itself broke says so in the app's words, and stays to be sent", async () => {
  const { server, outbox } = setup();
  const log = spyOn(console, "error").mockImplementation(() => {});
  const create = () => Promise.reject(new TypeError("Failed to fetch"));
  outbox.save("n1", fields({ body: "typed" }), null);
  const result = await new Syncer(outbox, { ...server.remote, create }).run();
  expect(result).toEqual({ status: "error", message: t.shell.notDone });
  expect(outbox.get("n1")).toMatchObject({ fields: { body: "typed" } });
  log.mockRestore();
});

test("a proxy's 403 or 404 neither moves a new note to the top nor copies a deleted one", async () => {
  const { server, outbox } = setup();
  const log = spyOn(console, "error").mockImplementation(() => {});
  const page = await server.remote.create({ id: "the-page", body: "page" });
  outbox.save("n1", { ...fields({ body: "typed" }), parent_id: page.id }, null);
  let asked = 0;
  const create = () => {
    asked++;
    return Promise.reject(new ApiError(403, undefined, ""));
  };
  const blocked = await new Syncer(outbox, { ...server.remote, create }).run();
  expect(blocked.status).toBe("error");
  expect(asked).toBe(1);
  expect(outbox.get("n1")).toMatchObject({ fields: { parent_id: page.id } });
  outbox.delete("n1");
  await new Syncer(outbox, server.remote).run();

  const note = await server.remote.create({ id: "gone-note", body: "v1" });
  outbox.save("gone-note", fields({ body: "v2" }), baseOf(note));
  await server.remote.delete("gone-note");
  const before = server.notes.size;
  const restore = () => Promise.reject(new ApiError(404, undefined, ""));
  const kept = await new Syncer(outbox, { ...server.remote, restore }).run();
  expect(kept.status).toBe("error");
  expect(server.notes.size).toBe(before);
  expect(outbox.get("gone-note")).toMatchObject({ fields: { body: "v2" } });
  log.mockRestore();
});

describe("an edit the server refuses", () => {
  const refusing = (server: ReturnType<typeof fakeServer>, status: number) => ({
    ...server.remote,
    create: async (input: Parameters<typeof server.remote.create>[0]) => {
      if (input.body === "refused") throw new ApiError(status, undefined, "refused");
      return server.remote.create(input);
    },
  });

  test("stays here with its reason, and the others go through", async () => {
    const logged = spyOn(console, "error").mockImplementation(() => {});
    const { server, outbox } = setup();
    outbox.save("n1", fields({ body: "refused" }), null);
    outbox.save("n2", fields({ body: "under it", parent_id: "n1" }), null);
    outbox.save("n3", fields({ body: "fine" }), null);
    expect(await new Syncer(outbox, refusing(server, 413)).run()).toMatchObject({
      status: "error",
    });
    expect(server.writes).toEqual(["create n3 fine"]);
    // A note under the refused one would be made at the top: it waits for its page.
    expect(outbox.all().map((p) => p.id)).toEqual(["n1", "n2"]);
    logged.mockRestore();
  });

  test("to a page the server has doesn't hold back the notes under it", async () => {
    const logged = spyOn(console, "error").mockImplementation(() => {});
    const { server, outbox } = setup();
    const page = await server.remote.create({ id: "page", ...fields({ body: "page" }) });
    outbox.save("page", fields({ body: "refused" }), baseOf(page));
    outbox.save("n2", fields({ body: "under it", parent_id: "page" }), null);
    const remote = {
      ...server.remote,
      update: () => Promise.reject(new ApiError(413, undefined, "refused")),
    };
    await new Syncer(outbox, remote).run();
    expect(server.notes.get("n2")?.parent_id).toBe("page");
    expect(outbox.all().map((p) => p.id)).toEqual(["page"]);
    logged.mockRestore();
  });

  test("for a failure of its own stops the rest, which would fail too", async () => {
    const logged = spyOn(console, "error").mockImplementation(() => {});
    const { server, outbox } = setup();
    outbox.save("n1", fields({ body: "refused" }), null);
    outbox.save("n2", fields({ body: "fine" }), null);
    await new Syncer(outbox, refusing(server, 500)).run();
    expect(server.writes).toEqual([]);
    logged.mockRestore();
  });
});
