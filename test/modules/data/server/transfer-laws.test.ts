// Export and import stated as a law over two real stores: what a restore from a backup gives back.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { ownerStore, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as fc from "fast-check";

import type { UserStoreShape } from "@/app/storage/store";
import { type ExportArchive, parseArchive } from "@/modules/data/domain/archive";
import { buildArchive } from "@/modules/data/server/transfer";

const MINUTE = 60 * 1000;

type Slot = 0 | 1 | 2 | 3;
type Op =
  | { do: "create" | "edit"; on: Slot; by: string; text: string; tags: string[] }
  | { do: "move"; on: Slot; to: Slot | null }
  | { do: "trash" | "restore" | "purge" | "pin" | "unpin" | "share" | "review"; on: Slot }
  | { do: "view" | "trash-view"; name: "Plans" | "Open"; query: string }
  | { do: "wait"; ms: number };

type State =
  | "history"
  | "nested"
  | "in-trash"
  | "under-trash"
  | "pinned"
  | "view"
  | "view-in-trash";

const slot = fc.constantFrom<Slot>(0, 0, 1, 1, 2, 3);
// Text as people write it: links, tasks, line ends and characters of more than one unit.
const text = fc.oneof(
  fc.constantFrom(
    "- [ ] a\n- [x] b",
    "[[note-0000]] and [[note-0001|one]]",
    "a\r\nb\n",
    "ação 📝",
    " ",
  ),
  fc.string({ unit: "grapheme", maxLength: 12 }),
);
const written = {
  on: slot,
  by: fc.constantFrom("human", "claude-code"),
  text,
  tags: fc.uniqueArray(fc.constantFrom("a", "status:done", "reference", "kind:template"), {
    maxLength: 2,
  }),
};
const op: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ do: fc.constant("create" as const), ...written }) },
  { weight: 5, arbitrary: fc.record({ do: fc.constant("edit" as const), ...written }) },
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constant("move" as const),
      on: slot,
      to: fc.option(slot, { freq: 5 }),
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({
      do: fc.constantFrom(
        "trash" as const,
        "restore" as const,
        "purge" as const,
        "pin" as const,
        "pin" as const,
        "unpin" as const,
        "share" as const,
        "review" as const,
      ),
      on: slot,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constantFrom("view" as const, "view" as const, "trash-view" as const),
      name: fc.constantFrom("Plans" as const, "Open" as const),
      query: fc.constantFrom("#a", "status"),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constant("wait" as const),
      ms: fc.constantFrom(1, MINUTE, 6 * MINUTE),
    }),
  },
);

const note = (on: Slot): Op => ({ do: "create", on, by: "human", text: `note ${on}`, tags: ["a"] });
const idOf = (on: Slot) => `note-000${on}`;

const apply = (s: UserStoreShape, step: Exclude<Op, { do: "wait" }>) =>
  Effect.gen(function* () {
    switch (step.do) {
      case "create":
        return yield* s.create({ id: idOf(step.on), body: step.text, tags: step.tags }, step.by);
      case "edit":
        return yield* s.update(idOf(step.on), { body: step.text, tags: step.tags }, step.by);
      case "move":
        return yield* s.update(idOf(step.on), {
          parent_id: step.to === null ? null : idOf(step.to),
        });
      case "trash":
        return yield* s.delete(idOf(step.on));
      case "restore":
        return yield* s.restore(idOf(step.on));
      case "purge":
        return yield* s.purge(idOf(step.on));
      case "pin":
        return yield* s.pin(idOf(step.on));
      case "unpin":
        return yield* s.unpin(idOf(step.on));
      case "share":
        return yield* s.share(idOf(step.on));
      case "review": {
        const entries = yield* s.activity({ target: idOf(step.on) });
        return yield* s.reviewActivity(entries.map((e) => e.id));
      }
      case "view": {
        const held = (yield* s.views).find((v) => v.name === step.name);
        return held
          ? yield* s.updateView(held.id, { query: step.query, layout: "board" })
          : yield* s.createView({ name: step.name, query: step.query });
      }
      case "trash-view": {
        const held = (yield* s.views).find((v) => v.name === step.name);
        return held && (yield* s.deleteView(held.id));
      }
      default:
        return step satisfies never;
    }
  });

/** An archive without what differs between two exports of the same things: the moment, the order. */
const contentOf = ({ notes, views, pins, activity }: ExportArchive) => ({
  notes: notes.toSorted((a, b) => a.id.localeCompare(b.id)),
  views: views.toSorted((a, b) => a.id.localeCompare(b.id)),
  pins,
  activity,
});

law<Op[], void, State>("archives: an account exported and imported", {
  statement:
    "Everything exported with its history and trash, imported into an empty account, exports the same again: notes with their text, dates, authors, pages and revisions, views, pins, the trash and the activity log. Importing it once more adds and changes nothing.",
  authority: "contracts/export-format.md; docs/storage.md, Restoring",
  limits:
    "Share links aren't exported. Ids another account has, older formats and damaged archives are test/modules/access/server/users.test.ts and transfer.test.ts.",
  inputs: fc.array(op, { minLength: 4, maxLength: 20 }).map((ops) => [note(0), note(1), ...ops]),
  runs: 6,
  states: ["history", "nested", "in-trash", "under-trash", "pinned", "view", "view-in-trash"],
  constructed: [
    {
      name: "a page in the trash with a note still under it, both pinned",
      enters: ["history", "nested", "in-trash", "under-trash", "pinned"],
      input: [
        note(0),
        note(1),
        { do: "move", on: 1, to: 0 },
        { do: "pin", on: 0 },
        { do: "pin", on: 1 },
        { do: "wait", ms: 6 * MINUTE },
        { do: "edit", on: 1, by: "claude-code", text: "changed", tags: [] },
        { do: "trash", on: 0 },
      ],
    },
    {
      name: "a view in use and one in the trash, with a purged note left in the log",
      enters: ["view", "view-in-trash"],
      input: [
        note(0),
        { do: "view", name: "Plans", query: "#a" },
        { do: "view", name: "Plans", query: "status" },
        { do: "view", name: "Open", query: "#a" },
        { do: "trash-view", name: "Open", query: "#a" },
        { do: "trash", on: 0 },
        { do: "purge", on: 0 },
      ],
    },
  ],
  check: async (ops, reach) => {
    const from = await testStore();
    const into = await testStore("2027-01-15T10:00:00.000Z");
    try {
      for (const step of ops) {
        if (step.do === "wait") await from.advance(step.ms);
        // What can't be done to a note as it is by now is skipped.
        else await from.run(Effect.flatMap(ownerStore, (s) => Effect.ignore(apply(s, step))));
      }
      const exported = (fixture: typeof from) =>
        fixture.run(
          Effect.flatMap(ownerStore, (s) => buildArchive(s, {}, { history: true, deleted: true })),
        );
      const importInto = async (archive: ExportArchive) => {
        const parsed = parseArchive(JSON.parse(JSON.stringify(archive)));
        if (!parsed.ok) throw new Error(`refused: ${JSON.stringify(parsed)}`);
        return into.run(
          Effect.flatMap(ownerStore, (s) => s.importArchive(parsed.archive, "human")),
        );
      };

      const original = await exported(from);
      const first = await importInto(original);
      expect(first.failed).toEqual([]);
      const copy = await exported(into);
      expect(contentOf(copy)).toEqual(contentOf(original));

      const again = await importInto(original);
      expect([again.failed, again.created, again.views.created, again.pins.created]).toEqual([
        [],
        0,
        0,
        0,
      ]);
      expect(again.activity?.created).toBe(0);
      expect(contentOf(await exported(into))).toEqual(contentOf(original));

      const trash = new Set(original.notes.filter((n) => n.deleted_at).map((n) => n.id));
      for (const n of original.notes) {
        if ((n.revisions?.length ?? 0) > 1) reach("history");
        if (n.parent_id) reach("nested");
        if (n.parent_id && trash.has(n.parent_id)) reach("under-trash");
      }
      if (trash.size > 0) reach("in-trash");
      if (original.pins.length > 0) reach("pinned");
      for (const v of original.views) reach("deleted_at" in v ? "view-in-trash" : "view");
    } finally {
      await from.dispose();
      await into.dispose();
    }
  },
});
