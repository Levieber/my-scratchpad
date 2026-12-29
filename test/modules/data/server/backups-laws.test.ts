// Pruning stated as a law over a bucket that several users' backups share.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { memoryBucket } from "@test/support";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import * as fc from "fast-check";

import { backupName, deleteUserBackups, PREFIX, prune } from "@/modules/data/server/backups";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2027-03-01T12:00:00.000Z");

// Ids that begin or end like another, so a name read loosely would hand one's backups to another.
const USERS = ["owner", "owner-2", "2", "own_er"] as const;
type User = (typeof USERS)[number];

/** A backup of `user` taken `hours` before now; after it, when negative (a clock gone wrong). */
type Taken = { user: User; hours: number };

type State = "week" | "day" | "month" | "only-one-left" | "pruned" | "from-the-future";

const hours = fc.oneof(
  { weight: 3, arbitrary: fc.integer({ min: 0, max: 9 * 24 }) },
  { weight: 4, arbitrary: fc.integer({ min: 6 * 24, max: 65 * 24 }) },
  { weight: 4, arbitrary: fc.integer({ min: 55 * 24, max: 420 * 24 }) },
  { weight: 1, arbitrary: fc.integer({ min: -48, max: 0 }) },
);

const FOREIGN = [`${PREFIX}notes.txt`, `${PREFIX}pad-owner-old.json.gz`, "images/owner.png"];

const isoOf = ({ hours: h }: Taken) => new Date(NOW - h * HOUR).toISOString();
const keyOf = (b: Taken) => PREFIX + backupName(isoOf(b), b.user);

/** Why the rule keeps `b` among one user's backups, or undefined when it doesn't. */
const keptAs = (b: Taken, all: readonly Taken[]): Exclude<State, "pruned"> | undefined => {
  const age = b.hours * HOUR;
  const newestIn = (length: number) =>
    !all.some((o) => o.hours < b.hours && isoOf(o).slice(0, length) === isoOf(b).slice(0, length));
  if (age < 0) return "from-the-future";
  if (age <= 7 * DAY) return "week";
  if (age <= 60 * DAY && newestIn("2027-03-01".length)) return "day";
  if (age <= 396 * DAY && newestIn("2027-03".length)) return "month";
  return all.some((o) => o.hours < b.hours) ? undefined : "only-one-left";
};

law<Taken[], void, State>("backups: pruning several users' backups in one bucket", {
  statement:
    "Pruning keeps, for each user on their own, every backup of 7 days, the newest of each day for 60 days and of each month for 13 months, and always the newest; it never touches anything else in the bucket, and doing it again removes nothing. Deleting one user's backups leaves everyone else's.",
  authority: "KEEP_RULE in src/modules/data/server/backups.ts; docs/storage.md, Backups",
  limits:
    "A bucket in memory that never fails; taking the backups is test/modules/data/server/backups.test.ts.",
  // Each time with the backups six hours around it: far apart, hardly any would share a day.
  inputs: fc
    .array(fc.record({ user: fc.constantFrom(...USERS), hours, more: fc.nat({ max: 5 }) }), {
      minLength: 1,
      maxLength: 20,
    })
    .map((runs) => {
      const all = runs.flatMap(({ user, hours: h, more }) =>
        Array.from({ length: more + 1 }, (_, i): Taken => ({ user, hours: h + i * 6 })),
      );
      return [...new Map(all.map((b) => [keyOf(b), b])).values()];
    }),
  states: ["week", "day", "month", "only-one-left", "pruned", "from-the-future"],
  constructed: [
    {
      name: "each part of the rule keeps one, and an older one of the same day goes",
      enters: ["week", "day", "month", "pruned"],
      input: [
        { user: "owner", hours: 1 },
        { user: "owner", hours: 20 * 24 },
        { user: "owner", hours: 20 * 24 + 6 },
        { user: "owner", hours: 200 * 24 },
      ],
    },
    {
      name: "a user whose only backup is years old keeps it, whatever others have",
      enters: ["week", "only-one-left"],
      input: [
        { user: "owner", hours: 1 },
        { user: "owner-2", hours: 900 * 24 },
      ],
    },
    {
      name: "a backup dated after now stays",
      enters: ["from-the-future", "week"],
      input: [
        { user: "owner", hours: -24 },
        { user: "owner", hours: 1 },
      ],
    },
  ],
  check: async (taken, reach) => {
    const { bucket, objects } = memoryBucket();
    for (const key of [...taken.map(keyOf), ...FOREIGN]) objects.set(key, new Uint8Array(1));
    const run = <A, E>(effect: Effect.Effect<A, E>) =>
      Effect.runPromise(
        TestClock.setTime(NOW).pipe(Effect.andThen(effect), Effect.provide(TestClock.layer())),
      );

    const kept = taken.filter((b) => {
      const why = keptAs(
        b,
        taken.filter((o) => o.user === b.user),
      );
      reach(why ?? "pruned");
      return why !== undefined;
    });
    const expected = [...kept.map(keyOf), ...FOREIGN].toSorted();

    const gone = await run(prune(bucket));
    expect([...objects.keys()].toSorted()).toEqual(expected);
    expect(gone).toHaveLength(taken.length - kept.length);

    expect(await run(prune(bucket))).toEqual([]);

    await run(deleteUserBackups(bucket, "owner"));
    expect([...objects.keys()].toSorted()).toEqual(
      [...kept.filter((b) => b.user !== "owner").map(keyOf), ...FOREIGN].toSorted(),
    );
  },
});
