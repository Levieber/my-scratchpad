// A credential limited to a tag reads an account as if it only ever held the notes with that tag.
import { expect, test } from "bun:test";

import { law } from "@test/laws";
import { ownerStore, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import { CurrentTransformer, type Transformer } from "effect/sql/Statement";
import * as fc from "fast-check";

import { EMPTIED, READ_AS_THEY_ARE, STOOD_IN } from "@/app/storage/limit";
import { Store, type UserStoreShape } from "@/app/storage/store";
import { DEFAULT_OWNER_ID } from "@/modules/access/storage/users";
import type { ListQuery } from "@/modules/notes/storage/note-search";

const LIMIT = { tag: "status:published" };
const TITLES = ["Alpha", "Beta", "Gamma", "Delta"];
const TAGS = [
  "kind:space",
  "kind:records",
  "kind:template",
  "status:draft",
  "blog",
  "amount:usd-5",
];

type Sample = {
  title: string;
  links: readonly string[];
  tags: readonly string[];
  visible: boolean;
  parent: number | null;
  pinned: boolean;
  trashed: boolean;
};

const sample: fc.Arbitrary<Sample> = fc.record({
  title: fc.constantFrom(...TITLES),
  links: fc.uniqueArray(fc.constantFrom(...TITLES), { maxLength: 2 }),
  tags: fc.uniqueArray(fc.constantFrom(...TAGS), { maxLength: 3 }),
  visible: fc.boolean(),
  parent: fc.option(fc.nat(7)),
  pinned: fc.boolean(),
  trashed: fc.boolean(),
});

const idOf = (i: number) => `sample-note-${i}`;
const reached = (n: Sample | undefined) => n !== undefined && n.visible && !n.trashed;
/** The page a note is made under: one made before it, so there is never a loop. */
const parentOf = ({ parent }: Sample, i: number) => (parent !== null && parent < i ? parent : null);

const SEARCHES: readonly ListQuery[] = [
  {},
  { q: "word" },
  { q: "Alpha" },
  { tags: ["blog"] },
  { anyTags: [["amount>=1", "status:*"]] },
  { notTags: ["blog"] },
  { parent: "none" },
  { pages: true },
  { space: "none" },
  { hideRecords: true },
  { sort: { by: "title", desc: false } },
  { under: "Alpha" },
];

const read = (store: UserStoreShape, count: number) =>
  Effect.gen(function* () {
    const ids = Array.from({ length: count }, (_, i) => idOf(i));
    const orNone = <A, E>(effect: Effect.Effect<A, E>) =>
      Effect.catch(effect, () => Effect.succeed("none" as const));
    const searches = [
      ...SEARCHES,
      ...ids.flatMap((id): ListQuery[] => [{ under: id }, { parent: id }, { space: id }]),
    ];
    return {
      lists: yield* Effect.forEach(searches, (q) => store.list(q)),
      counts: yield* Effect.forEach(searches, (q) => store.count(q)),
      tagRows: yield* store.tagRows(),
      orderedRows: yield* store.orderedRows(),
      notes: yield* Effect.forEach(ids, (id) => orNone(store.get(id))),
      many: yield* store.getMany(ids),
      links: yield* Effect.forEach(ids, (id) => orNone(store.links(id))),
      backlinks: yield* Effect.forEach(ids, (id) => orNone(store.backlinks(id))),
      renames: yield* Effect.forEach(ids, (id) => orNone(store.previewRenameLinks(id, "Beta"))),
      named: yield* Effect.forEach([...TITLES, ...ids], (name) => store.pagesNamed(name)),
      linked: [...(yield* store.notesNamed([...TITLES, ...ids]))],
      tags: yield* store.tags,
      properties: yield* store.properties,
      spaces: yield* store.spaces,
      templates: yield* store.templates,
      recurring: yield* store.recurring,
      pins: yield* store.pins,
    };
  });

/** A database with `notes`, every one of them or those a limited credential reaches. */
const held = async (notes: readonly Sample[], all: boolean) => {
  const fixture = await testStore();
  const inIt = <A, E>(use: (store: UserStoreShape) => Effect.Effect<A, E>) =>
    fixture.run(Effect.flatMap(ownerStore, use));
  for (const [i, note] of notes.entries()) {
    await fixture.advance(1000);
    if (!all && !reached(note)) continue;
    const parent = parentOf(note, i);
    const under = parent !== null && (all || reached(notes[parent])) ? idOf(parent) : null;
    await inIt((s) =>
      s.create({
        id: idOf(i),
        title: note.title,
        body: `word ${note.links.map((l) => `[[${l}]]`).join(" ")}`,
        tags: [...note.tags, ...(note.visible ? [LIMIT.tag] : [])],
        parent_id: under,
      }),
    );
    if (note.pinned) await inIt((s) => s.pin(idOf(i)));
  }
  // Trashed last: a page in the trash can't be given a note.
  for (const [i, note] of notes.entries())
    if (all && note.trashed) await inIt((s) => s.delete(idOf(i)));
  return fixture;
};

const NOTE = { links: [], tags: [], visible: true, parent: null, pinned: false, trashed: false };

law("A limited credential", {
  statement: "reads the same as an account that only holds the notes it reaches",
  authority: "docs/architecture.md, A limited credential",
  limits: "HTTP answers, files and history, which limit.test.ts covers",
  inputs: fc.array(sample, { minLength: 1, maxLength: 8 }),
  states: ["hidden page", "hidden title", "hidden in trash"],
  constructed: [
    {
      name: "a note under a hidden page in a visible Space",
      enters: ["hidden page"],
      input: [
        { ...NOTE, title: "Alpha", tags: ["kind:space"] },
        { ...NOTE, title: "Beta", visible: false, parent: 0 },
        { ...NOTE, title: "Gamma", parent: 1, pinned: true },
      ],
    },
    {
      name: "a link whose title a later hidden note shares",
      enters: ["hidden title"],
      input: [
        { ...NOTE, title: "Alpha" },
        { ...NOTE, title: "Beta", links: ["Alpha"] },
        { ...NOTE, title: "Alpha", visible: false },
      ],
    },
    {
      name: "a note with the tag in the trash",
      enters: ["hidden in trash"],
      input: [{ ...NOTE, title: "Alpha", trashed: true }],
    },
  ],
  seeds: [1, 2],
  runs: 15,
  check: async (notes, reach) => {
    if (
      notes.some(
        (n, i) => reached(n) && parentOf(n, i) !== null && !reached(notes[parentOf(n, i)!]),
      )
    )
      reach("hidden page");
    if (
      notes.some(
        (n) => reached(n) && notes.some((h) => !reached(h) && n.links.includes(h.title)),
      ) ||
      notes.some((n) => reached(n) && notes.some((h) => !reached(h) && h.title === n.title))
    )
      reach("hidden title");
    if (notes.some((n) => n.visible && n.trashed)) reach("hidden in trash");
    const whole = await held(notes, true);
    const only = await held(notes, false);
    try {
      const limited = await whole.run(
        Effect.gen(function* () {
          const store = yield* Store;
          return yield* store.within(
            LIMIT,
            DEFAULT_OWNER_ID,
          )(read(store.forUser(DEFAULT_OWNER_ID), notes.length));
        }),
      );
      expect(limited).toEqual(
        await only.run(Effect.flatMap(ownerStore, (s) => read(s, notes.length))),
      );
    } finally {
      await Promise.all([whole.dispose(), only.dispose()]);
    }
  },
});

test("every table is placed, so a new one is never read by a limited credential unnoticed", async () => {
  const { run, dispose } = await testStore();
  const tables = await run(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql<{ name: string }>`SELECT name FROM sqlite_master WHERE type = 'table'
        AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'notes_fts_%' AND name != 'schema_migrations'`;
    }),
  );
  await dispose();
  expect(tables.map((t) => t.name).toSorted()).toEqual(
    [...STOOD_IN, ...READ_AS_THEY_ARE, ...EMPTIED].toSorted(),
  );
});

test("a page is looked up by its id, never by reading every note of the account", async () => {
  const { run, dispose } = await testStore();
  const plans = await run(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* Store;
      const sent: (readonly [string, readonly unknown[]])[] = [];
      yield* store.within(
        LIMIT,
        DEFAULT_OWNER_ID,
      )(
        Effect.gen(function* () {
          const limited = (yield* CurrentTransformer)!;
          const recorded: Transformer = (...given) =>
            Effect.tap(limited(...given), (statement) =>
              Effect.sync(() => sent.push(statement.compile())),
            );
          yield* Effect.provideService(
            store.forUser(DEFAULT_OWNER_ID).list({ q: "word" }),
            CurrentTransformer,
            recorded,
          );
        }),
      );
      return yield* Effect.forEach(sent, ([text, params]) =>
        sql.unsafe<{ detail: string }>(`EXPLAIN QUERY PLAN ${text}`, params),
      );
    }),
  );
  await dispose();
  const steps = plans.flatMap((plan) => plan.map((step) => step.detail));
  expect(steps).toContain("RECURSIVE STEP");
  expect(steps.filter((step) => /^SEARCH t .*\(id=\?\)/.test(step))).not.toEqual([]);
  expect(steps.filter((step) => /^SCAN t\b|notes_owner/.test(step))).toEqual([]);
});

test("a write by a limited credential fails, even one its scopes should have stopped", async () => {
  const { run, dispose } = await testStore();
  const written = run(
    Effect.gen(function* () {
      const store = yield* Store;
      return yield* store.within(
        LIMIT,
        DEFAULT_OWNER_ID,
      )(store.forUser(DEFAULT_OWNER_ID).create({ title: "New", tags: [LIMIT.tag] }));
    }),
  );
  expect(String(await written.catch((e: unknown) => e))).toContain("tried to write");
  expect(await run(Effect.flatMap(ownerStore, (s) => s.count()))).toBe(0);
  await dispose();
});
