// What a link opens while changes wait to be sent, held against what it opens once they are.
import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import { fakeServer, fields, memoryStorage } from "@test/modules/offline/ui/fake-server";
import * as fc from "fast-check";

import { noteLinked, sameTitle } from "@/modules/notes/domain/links";
import { namedOnceSent } from "@/modules/offline/ui/helpers/named";
import { baseOf, fieldsOf, Outbox } from "@/modules/offline/ui/helpers/outbox";
import { localNote } from "@/modules/offline/ui/helpers/pending";
import { Syncer } from "@/modules/offline/ui/helpers/sync";
import type { Note } from "@/shared/domain/domain";

const TITLES = ["Plan", "plan ", "Trip"] as const;
const IDS = ["n0", "n1", "n2", "n3"] as const;
const aTitle = fc.constantFrom(...TITLES);
const anId = fc.constantFrom(...IDS);

type Op =
  | { type: "write"; id: string; title: string }
  | { type: "type"; id: string }
  | { type: "clear"; id: string }
  | { type: "delete"; id: string }
  | { type: "undo"; id: string }
  | { type: "trashed-elsewhere"; id: string }
  | { type: "renamed-elsewhere"; id: string; title: string }
  | { type: "sync" }
  | { type: "offline"; on: boolean }
  | { type: "lose-answer" };

const op = fc.oneof<fc.Arbitrary<Op>[]>(
  fc.record({ type: fc.constant("write" as const), id: anId, title: aTitle }),
  fc.record({ type: fc.constant("type" as const), id: anId }),
  fc.record({ type: fc.constant("clear" as const), id: anId }),
  fc.record({ type: fc.constant("delete" as const), id: anId }),
  fc.record({ type: fc.constant("undo" as const), id: anId }),
  fc.record({ type: fc.constant("trashed-elsewhere" as const), id: anId }),
  fc.record({ type: fc.constant("renamed-elsewhere" as const), id: anId, title: aTitle }),
  fc.constant({ type: "sync" as const }),
  fc.record({ type: fc.constant("offline" as const), on: fc.boolean() }),
  fc.constant({ type: "lose-answer" as const }),
);

/** `GET /api/notes/named` by the server's rules: an id first, else the latest note so titled. */
function serverNames(notes: Iterable<Note>, target: string) {
  const live = [...notes].toSorted((a, b) => b.updated_at.localeCompare(a.updated_at));
  const byId = live.find((n) => n.id === target) ?? null;
  const byTitle = live.filter((n) => sameTitle(n.title, target));
  return { byId, byTitle, link: byId ?? byTitle[0] ?? null };
}

type State =
  | "unsent"
  | "renamed-away"
  | "renamed-elsewhere"
  | "deleted-here"
  | "undone"
  | "not-known"
  | "lost-answer";

law("a link opens the note it would if everything here were sent", {
  statement:
    "Whatever edits, renames, deletes, lost connections and lost answers come in any order, a link names the note it names once the outbox is sent, or says that it isn't sure; it is sure that there is none only when none has the title then, so following it never makes a second note. A form finds the same notes by title.",
  authority:
    "src/modules/offline/ui/helpers/named.ts, by the rules of notesNamed in src/modules/notes/storage/note-links.ts",
  limits:
    "One tab. The answer is the server's at that moment: named.hook.ts asks again when a write lands meanwhile. Left out, since this device can't know of them before it sends, and a doubt at each would be one at every link while anything waits: a note changed elsewhere and then deleted here, which stays; one renamed and then put in the trash elsewhere while it was typed in here; and one changed elsewhere whose create, sent from here, got no answer. The in-memory server of test/modules/offline/ui/fake-server.ts.",
  inputs: fc.record({
    seeded: fc.array(aTitle, { maxLength: 3 }),
    ops: fc.array(op, { maxLength: 14 }),
    target: fc.constantFrom("Plan", "TRIP", "n0", "n3"),
  }),
  states: [
    "unsent",
    "renamed-away",
    "renamed-elsewhere",
    "deleted-here",
    "undone",
    "not-known",
    "lost-answer",
  ] as State[],
  constructed: [
    {
      name: "a note made offline",
      enters: ["unsent"],
      input: {
        seeded: [],
        ops: [
          { type: "offline", on: true },
          { type: "write", id: "n0", title: "Plan" },
        ],
        target: "Plan",
      },
    },
    {
      name: "a note whose create got through and its answer didn't",
      enters: ["unsent", "lost-answer"],
      input: {
        seeded: [],
        ops: [
          { type: "write", id: "n0", title: "Plan" },
          { type: "lose-answer" },
          { type: "sync" },
        ],
        target: "Plan",
      },
    },
    {
      name: "a note renamed here",
      enters: ["renamed-away"],
      input: {
        seeded: ["Plan"],
        ops: [{ type: "write", id: "n0", title: "Trip" }],
        target: "Plan",
      },
    },
    {
      name: "a note typed in here and renamed elsewhere",
      enters: ["renamed-elsewhere"],
      input: {
        seeded: ["Plan"],
        ops: [
          { type: "type", id: "n0" },
          { type: "renamed-elsewhere", id: "n0", title: "Trip" },
        ],
        target: "Plan",
      },
    },
    {
      name: "a note whose delete landed and was undone",
      enters: ["undone"],
      input: {
        seeded: ["Plan"],
        ops: [{ type: "delete", id: "n0" }, { type: "sync" }, { type: "undo", id: "n0" }],
        target: "Plan",
      },
    },
    {
      name: "a note typed in here and put in the trash elsewhere",
      enters: ["not-known"],
      input: {
        seeded: ["Plan"],
        ops: [
          { type: "type", id: "n0" },
          { type: "trashed-elsewhere", id: "n0" },
        ],
        target: "Plan",
      },
    },
    {
      name: "a rename whose answer was lost, typed back",
      enters: ["lost-answer", "not-known"],
      input: {
        seeded: ["Plan"],
        ops: [
          { type: "write", id: "n0", title: "Trip" },
          { type: "lose-answer" },
          { type: "sync" },
          { type: "write", id: "n0", title: "Plan" },
        ],
        target: "Plan",
      },
    },
    {
      name: "a note of the server's cleared here, named by its id",
      enters: [],
      input: { seeded: ["Plan"], ops: [{ type: "clear", id: "n0" }], target: "n0" },
    },
    {
      name: "a note whose create got through unanswered, then cleared",
      enters: ["lost-answer"],
      input: {
        seeded: [],
        ops: [
          { type: "write", id: "n0", title: "Plan" },
          { type: "lose-answer" },
          { type: "sync" },
          { type: "clear", id: "n0" },
        ],
        target: "Plan",
      },
    },
    {
      name: "a delete undone before it was sent, of a note renamed elsewhere",
      enters: ["undone"],
      input: {
        seeded: ["Trip"],
        ops: [
          { type: "delete", id: "n0" },
          { type: "undo", id: "n0" },
          { type: "renamed-elsewhere", id: "n0", title: "Plan" },
        ],
        target: "Plan",
      },
    },
    {
      name: "the older of two deleted and undone before it was sent",
      enters: ["undone"],
      input: {
        seeded: ["Plan", "Plan"],
        ops: [
          { type: "delete", id: "n0" },
          { type: "undo", id: "n0" },
        ],
        target: "Plan",
      },
    },
    {
      name: "the latest of three deleted here",
      enters: ["deleted-here", "not-known"],
      input: {
        seeded: ["Plan", "Plan", "Plan"],
        ops: [{ type: "delete", id: "n2" }],
        target: "Plan",
      },
    },
  ],
  runs: 300,
  check: async ({ seeded, ops, target }, reach) => {
    const server = fakeServer();
    const outbox = new Outbox(memoryStorage(), "named-laws");
    let copies = 0;
    const syncer = new Syncer(outbox, server.remote, () => `copy-${++copies}`);
    for (const [i, title] of seeded.entries())
      await server.remote.create({ id: IDS[i]!, ...fields({ title, body: "seeded" }) });
    // Out of the editor's reach until Undo, which has the note as it was shown.
    const deleted = new Map<string, Note>();
    let typed = 0;
    const shown = (id: string) => {
      const waiting = outbox.get(id);
      const note = server.notes.get(id);
      return waiting?.op === "save" ? waiting.fields : note && fieldsOf(note);
    };
    /** Whether a change made elsewhere to a note this device waits to write is one it can tell of. */
    const told = (id: string) => {
      const waiting = outbox.get(id);
      const edit = waiting?.op === "delete" ? waiting.edit : waiting;
      return !edit || edit.base?.title === server.notes.get(id)?.title;
    };
    for (const o of ops) {
      if (o.type === "sync") await syncer.run();
      else if (o.type === "offline") server.state.offline = o.on;
      else if (o.type === "lose-answer") {
        server.state.losesNext = true;
        reach("lost-answer");
      } else if (o.type === "renamed-elsewhere") {
        if (server.notes.has(o.id) && outbox.get(o.id)?.op !== "delete" && told(o.id))
          server.edit(o.id, { title: o.title, author: "agent" });
      } else if (o.type === "trashed-elsewhere") {
        const note = server.notes.get(o.id);
        if (note && told(o.id) && server.notes.delete(o.id)) server.trash.set(o.id, note);
      } else if (o.type === "undo") {
        const note = deleted.get(o.id);
        if (note) outbox.undelete(note);
        deleted.delete(o.id);
      } else if (!deleted.has(o.id)) {
        const note = server.notes.get(o.id);
        const now = shown(o.id);
        if (o.type === "delete") {
          if (!now || (note && outbox.get(o.id) && !told(o.id))) continue;
          deleted.set(o.id, note ?? localNote(o.id, now));
          outbox.delete(o.id, note ? baseOf(note) : null);
          // A new note's id is its own, never one of a note in the trash.
        } else if (now || (o.type === "write" && !server.trash.has(o.id))) {
          const title = o.type === "write" ? o.title : o.type === "type" ? now!.title : "";
          const body = o.type === "clear" ? "" : `typed ${++typed}`;
          const text = fields({ title, body, parent_id: null });
          outbox.save(o.id, text, note ? baseOf(note) : null);
        }
      }
    }
    server.state.losesNext = false;

    const answer = serverNames(server.notes.values(), target);
    // The server gives the notes with a title in no order, and the lists here the latest first.
    const unordered = { ...answer, byTitle: answer.byTitle.toReversed() };
    const answers = [
      namedOnceSent(target, unordered, outbox.all()),
      namedOnceSent(target, answer, outbox.all(), true),
    ];
    for (const p of outbox.all()) {
      if (p.op === "delete") reach("deleted-here");
      else if (p.back) reach("undone");
      else if (!p.base) reach("unsent");
      else if (!sameTitle(p.fields.title, p.base.title)) reach("renamed-away");
      else if (!sameTitle(server.notes.get(p.id)?.title ?? "", p.base.title))
        reach("renamed-elsewhere");
    }

    server.state.offline = false;
    for (let run = 0; run < 3 && outbox.all().length; run++) await syncer.run();
    expect(outbox.all()).toEqual([]);
    const then = serverNames(server.notes.values(), target);
    for (const named of answers) {
      // Not sure, it says so where it names none, and starts no note.
      if (!named.sure) {
        reach("not-known");
        continue;
      }
      const ids = (notes: readonly { id: string }[]) => notes.map((n) => n.id).toSorted();
      expect(ids(named.byTitle)).toEqual(ids(then.byTitle));
      expect(named.byTitle.every((n) => sameTitle(n.title, target))).toBe(
        then.byTitle.every((n) => sameTitle(n.title, target)),
      );
      const said = noteLinked(target, named);
      if (said === "ambiguous") {
        reach("not-known");
        expect(then.byTitle.length).toBeGreaterThan(1);
      } else expect(said?.id ?? null).toBe(then.link?.id ?? null);
    }
    return undefined;
  },
});

describe("what a name stands for while changes wait", () => {
  const none = { byId: null, byTitle: [], link: null };
  const note = (id: string, title: string) => ({ id, title });

  test("a note made here and left empty names nothing, as it is never sent", () => {
    const outbox = new Outbox(null);
    outbox.save("n0", fields(), null);
    expect(namedOnceSent("", none, outbox.all()).byTitle).toEqual([]);
  });

  test("an untitled note is named by its first line, as the server titles it", () => {
    const outbox = new Outbox(null);
    outbox.save("n0", fields({ body: "# Plan\n\nmore" }), null);
    expect(namedOnceSent("plan", none, outbox.all()).link).toEqual(note("n0", "Plan"));
  });

  test("the latest of three deleted here leaves the next one named, where their order is known", () => {
    const outbox = new Outbox(null);
    outbox.delete("n2");
    const byTitle = ["n2", "n1", "n0"].map((id) => note(id, "Plan"));
    const answer = { byId: null, byTitle, link: byTitle[0]! };
    expect(namedOnceSent("Plan", answer, outbox.all(), true).link?.id).toBe("n1");
    expect(namedOnceSent("Plan", answer, outbox.all()).link).toBeUndefined();
  });

  test("a form finds two notes of one title, whichever of them was sent", () => {
    const outbox = new Outbox(null);
    outbox.save("n1", fields({ title: "Plan" }), null);
    const named = namedOnceSent(
      "Plan",
      { byId: null, byTitle: [note("n0", "Plan")], link: note("n0", "Plan") },
      outbox.all(),
    );
    expect(named.byTitle.map((n) => n.id)).toEqual(["n0", "n1"]);
  });

  test("an id is found whatever its capitals, as the server finds it", () => {
    const outbox = new Outbox(null);
    outbox.save("aB3", fields({ title: "Plan" }), null);
    expect(namedOnceSent("ab3", none, outbox.all()).byId).toEqual(note("aB3", "Plan"));
  });
});
