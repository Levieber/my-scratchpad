// Ids that repeat, against the real store: what each account wrote is still its own, and all there.
import { expect, test } from "bun:test";

import { law } from "@test/laws";
import { testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as fc from "fast-check";

import { Store } from "@/app/storage/store";
import { DEFAULT_OWNER_ID } from "@/modules/access/storage/users";
import { type ImportResult, parseArchive } from "@/modules/data/domain/archive";
import { NOTE_ID, newId } from "@/shared/domain/ids";
import { MakeId } from "@/shared/storage/free-id";

/** Hands out each of `ids` in turn, and only then ones that never repeat. */
const repeating = (ids: readonly string[]) => {
  const left = [...ids];
  return () => left.shift() ?? newId();
};

const POOL = ["same-id-a", "same-id-b", "same-id-c"] as const;
const anId = fc.constantFrom(...POOL);
type Account = "one" | "two";
type Op = { by: Account } & (
  | { do: "create"; id?: string }
  | { do: "import"; ids: (string | undefined)[] }
  | { do: "trash" }
);
const by = fc.constantFrom<Account>("one", "two");
const op: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ do: fc.constant("create" as const), by, id: anId }, { requiredKeys: ["do", "by"] }),
  fc.record({
    do: fc.constant("import" as const),
    by,
    // An archive names each of its notes once.
    ids: fc.tuple(fc.subarray([...POOL]), fc.nat({ max: 3 })).chain(([named, bare]) =>
      fc.shuffledSubarray([...named, ...Array<undefined>(bare).fill(undefined)], {
        minLength: named.length + bare,
      }),
    ),
  }),
  fc.record({ do: fc.constant("trash" as const), by }),
);

type State = "made-again" | "imported-past-a-taken-id" | "refused-own" | "taken-by-the-other";

law<{ made: string[]; ops: Op[] }, void, State>("ids: whatever repeats, no note is lost", {
  statement:
    "However often the ids the server makes and the ones clients choose repeat, within an account or between two, a note is either refused as taken or kept as it was written, in its own account only; an import never skips a note that came without an id.",
  authority: "docs/architecture.md; contracts/export-format.md",
  limits:
    "Two accounts on one database, one write at a time. An imported note whose id its own account has is skipped, as the format says. What the PWA does when refused is test/modules/offline/ui/outbox-laws.test.ts.",
  inputs: fc.record({
    made: fc.array(anId, { maxLength: 12 }),
    ops: fc.array(op, { minLength: 1, maxLength: 10 }),
  }),
  runs: 25,
  states: ["made-again", "imported-past-a-taken-id", "refused-own", "taken-by-the-other"],
  constructed: [
    {
      name: "an import whose made ids repeat, one of them a later note's own",
      enters: ["made-again", "imported-past-a-taken-id"],
      input: {
        made: ["same-id-a", "same-id-a", "same-id-b", "same-id-c"],
        ops: [
          { do: "create", by: "one" },
          { do: "import", by: "one", ids: [undefined, undefined, "same-id-b"] },
        ],
      },
    },
    {
      name: "two accounts that choose the same id",
      enters: ["refused-own", "taken-by-the-other"],
      input: {
        made: ["same-id-a"],
        ops: [
          { do: "create", by: "one", id: "same-id-a" },
          { do: "create", by: "two", id: "same-id-a" },
          { do: "create", by: "two" },
          { do: "import", by: "two", ids: ["same-id-a", undefined] },
        ],
      },
    },
  ],
  check: async ({ made, ops }, reach) => {
    const db = await testStore();
    try {
      const two = await db.run(Effect.flatMap(Store, (s) => s.createUser("Two")));
      const accounts = { one: DEFAULT_OWNER_ID, two: two.id };
      const wrote = { one: new Map<string, string>(), two: new Map<string, string>() };
      const makeId = repeating(made);
      const as = (account: Account) => Effect.map(Store, (s) => s.forUser(accounts[account]));
      let written = 0;
      for (const step of ops) {
        const mine = wrote[step.by];
        const other = wrote[step.by === "one" ? "two" : "one"];
        const has = (id: string) => mine.has(id) || other.has(id);
        await db.run(
          Effect.gen(function* () {
            const store = yield* as(step.by);
            if (step.do === "trash") {
              const [first] = mine.keys();
              if (first) yield* Effect.ignore(store.delete(first));
            } else if (step.do === "create") {
              const body = `note ${++written}`;
              const refused = yield* store.create({ ...(step.id && { id: step.id }), body }).pipe(
                Effect.map((note) => {
                  expect(has(note.id)).toBe(false);
                  mine.set(note.id, body);
                  return false;
                }),
                Effect.catchTag("NoteExists", () => Effect.succeed(true)),
              );
              // Only an id the client chose can be refused, and only when a note has it.
              expect(refused).toBe(step.id !== undefined && has(step.id) && !isLast(mine, body));
              if (refused) reach("refused-own");
            } else {
              const notes = step.ids.map((id) => ({
                ...(id && { id }),
                body: `note ${++written}`,
              }));
              const parsed = parseArchive({ format: "pad-export", version: 2, notes });
              if (!parsed.ok) throw new Error("refused");
              const before = new Set(mine.keys());
              const result: ImportResult = yield* store.importArchive(parsed.archive, "human");
              expect(result.failed).toEqual([]);
              const all = yield* store.list({ limit: 500, hideRecords: false });
              const bare = notes.filter((n) => !n.id);
              for (const n of bare) {
                const kept = all.filter((k) => k.body === n.body);
                expect(kept).toHaveLength(1);
                if (made.length) reach("imported-past-a-taken-id");
              }
              // Skipped: only a note whose id, or the one made from it, this account had.
              expect(result.skipped).toBeLessThanOrEqual(notes.length - bare.length);
              if (notes.some((n) => n.id && other.has(n.id))) reach("taken-by-the-other");
              for (const k of all) if (!before.has(k.id)) mine.set(k.id, k.body);
            }
          }).pipe(
            Effect.provideService(MakeId, () => {
              const id = makeId();
              if (has(id)) reach("made-again");
              return id;
            }),
          ),
        );
      }
      for (const account of ["one", "two"] as const) {
        const kept = await db.run(
          Effect.gen(function* () {
            const store = yield* as(account);
            const read = { limit: 500, hideRecords: false };
            return [...(yield* store.list(read)), ...(yield* store.list({ ...read, trash: true }))];
          }),
        );
        expect(new Map(kept.map((n) => [n.id, n.body]))).toEqual(wrote[account]);
      }
    } finally {
      await db.dispose();
    }
  },
});

const isLast = (mine: Map<string, string>, body: string) => [...mine.values()].at(-1) === body;

test("every other id the server makes is made again when a row has it", async () => {
  const db = await testStore();
  // Each kind of row is made twice from the same id: the second must not collide.
  const twice = () => repeating(["same-id-a", "same-id-a", "free-id-b"]);
  const ids = await db.run(
    Effect.gen(function* () {
      const store = yield* Store;
      const mine = store.forUser(DEFAULT_OWNER_ID);
      const pair = <E, R>(make: (n: number) => Effect.Effect<{ id: string }, E, R>) =>
        Effect.map(Effect.provideService(Effect.all([make(1), make(2)]), MakeId, twice()), (rows) =>
          rows.map((row) => row.id),
        );
      return {
        users: yield* pair((n) => store.createUser(`User ${n}`)),
        roles: yield* pair((n) => store.createRole({ name: `Role ${n}`, position: n, scopes: [] })),
        files: yield* pair((n) =>
          Effect.gen(function* () {
            const id = yield* mine.freeFileId;
            const file = { id, name: `${n}.pdf`, type: "application/pdf", bytes: 1 };
            yield* mine.reserveFile({ ...file, sha256: `hash ${n}` }, 100);
            return { id };
          }),
        ),
        views: yield* pair((n) => mine.createView({ name: `View ${n}`, query: "a" })),
        invites: yield* pair((n) =>
          store.createInvite({
            token_hash: `hash ${n}`,
            role_id: "member",
            created_by: DEFAULT_OWNER_ID,
            expires_at: "2027-01-01T00:00:00.000Z",
          }),
        ),
        tokens: yield* pair((n) =>
          store.createToken({
            owner_id: DEFAULT_OWNER_ID,
            name: `Token ${n}`,
            token_hash: `hash ${n}`,
            scopes: [],
            author: null,
            caller: null,
            allowed_clients: [],
            expires_at: null,
            limit: null,
          }),
        ),
      };
    }),
  );
  await db.dispose();
  for (const [kind, made] of Object.entries(ids))
    expect([kind, ...made]).toEqual([kind, "same-id-a", "free-id-b"]);
});

test("ids sort by when they are made, and don't repeat in a large import", () => {
  const made = Array.from({ length: 200_000 }, newId);
  expect(new Set(made).size).toBe(made.length);
  const times = made.map((id) => id.slice(0, 13));
  expect(times).toEqual(times.toSorted());
  // Version 7, and the variant of RFC 9562: what Postgres reads as a UUID.
  expect(made[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(made[0]).toMatch(NOTE_ID);
  expect(
    Math.abs(Number.parseInt(made[0]!.replace("-", "").slice(0, 12), 16) - Date.now()),
  ).toBeLessThan(60_000);
});
