// The stand-in server of these tests writes as the real one does, or a law on top of it holds
// against rules that nobody has.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { fakeServer, fields } from "@test/modules/offline/ui/fake-server";
import { ownerStore, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as fc from "fast-check";

import type { UserStoreShape } from "@/app/storage/store";
import type { Note } from "@/shared/domain/domain";

const aNote = fc.constantFrom("note-one", "note-two");
const text = fc.record({
  title: fc.constantFrom<string[]>("Plan", "Trip"),
  body: fc.constantFrom<string[]>("", "text"),
  tags: fc.constantFrom<string[][]>([], ["a"]),
});
const op = fc.oneof(
  fc.record({ type: fc.constant("create" as const), id: aNote, text }),
  fc.record({ type: fc.constant("update" as const), id: aNote, text, stale: fc.boolean() }),
  fc.record({ type: fc.constant("delete" as const), id: aNote }),
  fc.record({ type: fc.constant("restore" as const), id: aNote }),
);

type Op = typeof op extends fc.Arbitrary<infer O> ? O : never;
type Side = "real" | "fake";
type Use = <A, E>(write: (store: UserStoreShape) => Effect.Effect<A, E>) => Promise<A | null>;

/** What each server answers to one write: the note, nothing for a delete, or null when refused. */
function both(
  o: Op,
  use: Use,
  version: (side: Side) => string,
  remote: ReturnType<typeof fakeServer>["remote"],
): Promise<[Note | void | null, Note | void | null]> {
  const orNull = <A>(write: Promise<A>) => write.catch(() => null);
  if (o.type === "create")
    return Promise.all([
      use((s) => s.create({ id: o.id, ...o.text })),
      orNull(remote.create({ id: o.id, ...fields(o.text) })),
    ]);
  if (o.type === "update")
    return Promise.all([
      use((s) => s.update(o.id, o.text, "human", (cur) => cur.updated_at === version("real"))),
      orNull(remote.update(o.id, o.text, version("fake"))),
    ]);
  if (o.type === "delete")
    return Promise.all([use((s) => s.delete(o.id)), orNull(remote.delete(o.id))]);
  return Promise.all([use((s) => s.restore(o.id)), orNull(remote.restore(o.id))]);
}

const FIRST = { title: "Plan", body: "", tags: [] };

law("the stand-in server writes as the real one", {
  statement:
    "Whatever creates, edits, deletes and restores come in any order, both servers take or refuse each, keep the same text, and give a note a new version for the same writes.",
  authority: "src/modules/notes/storage/notes.ts",
  limits:
    "Titles and tags as the server stores them: the stand-in doesn't tidy them. Not the parents, nor what it is told to refuse or lose.",
  inputs: fc.array(op, { maxLength: 12 }),
  states: ["refused", "new-version", "same-version", "restored"],
  constructed: [
    {
      name: "an edit that changes nothing, one that does, and a restore",
      enters: ["same-version", "new-version", "restored", "refused"],
      input: [
        { type: "create", id: "note-one", text: FIRST },
        { type: "update", id: "note-one", text: FIRST, stale: false },
        { type: "update", id: "note-one", text: { ...FIRST, title: "Trip" }, stale: false },
        { type: "update", id: "note-one", text: FIRST, stale: true },
        { type: "delete", id: "note-one" },
        { type: "restore", id: "note-one" },
      ],
    },
  ],
  runs: 25,
  async check(ops, reach) {
    const fixture = await testStore();
    const { remote } = fakeServer();
    /** The version each server gave a note last: theirs to compare, not to equal. */
    const versions = { real: new Map<string, string>(), fake: new Map<string, string>() };
    const outcome = (side: Side, id: string, note: Note | void | null) => {
      if (note === null) return "refused";
      if (!note) return "done";
      const before = versions[side].get(id);
      versions[side].set(id, note.updated_at);
      const { title, body, tags } = note;
      return { title, body, tags, kept: before === note.updated_at };
    };
    try {
      for (const o of ops) {
        await fixture.advance(1000);
        const use = <A, E>(write: (store: UserStoreShape) => Effect.Effect<A, E>) =>
          fixture.run(
            Effect.flatMap(ownerStore, (s) => Effect.catch(write(s), () => Effect.succeed(null))),
          );
        const version = (side: Side) =>
          o.type === "update" && o.stale ? "another" : (versions[side].get(o.id) ?? "none");
        const [real, fake] = await both(o, use, version, remote);
        const said = outcome("real", o.id, real);
        expect({ o, said: outcome("fake", o.id, fake) }).toEqual({ o, said });
        if (said === "refused") reach("refused");
        else if (said !== "done" && o.type === "restore") reach("restored");
        else if (said !== "done" && o.type === "update")
          reach(said.kept ? "same-version" : "new-version");
      }
    } finally {
      await fixture.dispose();
    }
  },
});
