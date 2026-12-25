// What the clean-up may delete, stated as a law over months of two accounts' notes and backups.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { memoryBucket, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as fc from "fast-check";

import { Store } from "@/app/storage/store";
import { type ExportArchive, parseArchive } from "@/modules/data/domain/archive";
import { listBackups, ownerOfBackup, PREFIX, runBackup } from "@/modules/data/server/backups";
import { cleanUpFiles } from "@/modules/files/server/clean-up";
import { fileKey } from "@/modules/files/server/file-key";
import { restoreFiles } from "@/modules/files/server/restore";

const DAY = 24 * 60 * 60 * 1000;
const QUOTA = 1000;
const FILES = ["file-0001", "file-0002"] as const;

/** `who` is one of two accounts; both keep files under the same ids. */
type Step =
  | { do: "mention" | "unmention" | "purge" | "upload" | "erase"; who: number; file: number }
  | { do: "restore"; who: number }
  | { do: "backup" }
  | { do: "wait"; days: number };

type State =
  | "kept-by-version"
  | "hidden"
  | "deleted"
  | "held-by-backup"
  | "back-by-note"
  | "back-by-backup"
  | "erased";

const who = fc.nat({ max: 1 });
const step: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      do: fc.constantFrom("mention", "unmention", "purge", "upload", "erase"),
      who,
      file: fc.nat({ max: 1 }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("restore" as const), who }) },
  { weight: 2, arbitrary: fc.constant({ do: "backup" as const }) },
  {
    weight: 4,
    arbitrary: fc.record({
      do: fc.constant("wait" as const),
      days: fc.constantFrom(1, 29, 30, 200, 397),
    }),
  },
);

const each = (...steps: Step[]) => steps;
const at = { who: 0, file: 0 };

law<Step[], void, State>("files: cleaning up what nothing mentions", {
  statement:
    "A file opens while a note or a saved version mentions it, and for 30 days after the last one that did, and not later. Its bytes stay for as long as it opens or any backup left lists it, unless its owner deletes it, which only a note's own text prevents. One account's notes and backups never keep, hide or delete another's file.",
  authority: "docs/storage.md, Unused files",
  limits:
    "The clean-up runs after every step, as it does hourly; a bucket that never fails, and accounts that stay.",
  inputs: fc.array(step, { minLength: 3, maxLength: 14 }),
  states: [
    "kept-by-version",
    "hidden",
    "deleted",
    "held-by-backup",
    "back-by-note",
    "back-by-backup",
    "erased",
  ],
  constructed: [
    {
      name: "a file only a saved version mentions opens for as long as the note is there",
      enters: ["kept-by-version"],
      input: each(
        { do: "mention", ...at },
        { do: "unmention", ...at },
        { do: "wait", days: 30 },
        { do: "wait", days: 397 },
      ),
    },
    {
      name: "a file no backup lists goes 13 months after it was hidden",
      enters: ["hidden", "deleted"],
      input: each({ do: "wait", days: 30 }, { do: "wait", days: 397 }),
    },
    {
      name: "the only backup is older than the file's end, so it can still bring it back",
      enters: ["hidden", "held-by-backup", "back-by-backup"],
      input: each(
        { do: "mention", ...at },
        { do: "backup" },
        { do: "purge", ...at },
        { do: "wait", days: 30 },
        { do: "wait", days: 397 },
        { do: "restore", who: 0 },
      ),
    },
    {
      name: "one deleted by its owner is gone though a version mentions it and a backup lists it",
      enters: ["erased"],
      input: each(
        { do: "mention", ...at },
        { do: "backup" },
        { do: "erase", ...at },
        { do: "unmention", ...at },
        { do: "erase", ...at },
        { do: "wait", days: 1 },
        { do: "upload", ...at },
      ),
    },
    {
      name: "a hidden file a note mentions again is back",
      enters: ["hidden", "back-by-note"],
      input: each({ do: "wait", days: 30 }, { do: "mention", ...at }),
    },
  ],
  runs: 25,
  check: async (steps, reach) => {
    const { run, advance, dispose } = await testStore();
    const { bucket, objects } = memoryBucket();
    const store = await run(Store);
    const users = ["owner", (await run(store.createUser("Second"))).id];
    const upload = (user: string, id: string) =>
      Effect.gen(function* () {
        const s = store.forUser(user);
        const file = { id, name: "a.txt", type: "text/plain", bytes: 1, sha256: "a".repeat(64) };
        const { stored } = yield* s.reserveFile(file, QUOTA);
        if (stored) return;
        yield* Effect.promise(() => bucket.write(fileKey(user, id), new Uint8Array(1), file.type));
        yield* s.finishFile(file, QUOTA);
      });

    // What the law says of each file: whether a note mentions it, and when one last did.
    let day = 0;
    const key = (user: number, file: number) => `${user}/${file}`;
    const seen = new Map<string, number>();
    const mentioned = new Set<string>();
    const unmentioned = new Set<string>();
    const erased = new Set<string>();
    const hidden = (k: string) => !mentioned.has(k) && day - seen.get(k)! >= 30;
    const noteId = (user: number, file: number) => `note-of-${user}-${file}`;

    try {
      for (const user of [0, 1])
        for (const file of [0, 1]) {
          await run(upload(users[user]!, FILES[file]!));
          seen.set(key(user, file), 0);
        }
      await run(cleanUpFiles(store, bucket, bucket));

      for (const s of steps) {
        const wasHidden = new Set([...seen.keys()].filter(hidden));
        if (s.do === "wait") {
          await advance(s.days * DAY);
          day += s.days;
        } else if (s.do === "backup") await run(runBackup(store, bucket));
        else if (s.do === "restore") {
          const mine = store.forUser(users[s.who]!);
          const backup = (await run(listBackups(bucket))).findLast(
            (b) => ownerOfBackup(b) === users[s.who],
          );
          if (!backup) continue;
          const parsed = parseArchive(
            JSON.parse(
              new TextDecoder().decode(
                Bun.gunzipSync(new Uint8Array(objects.get(PREFIX + backup.name)!)),
              ),
            ),
          );
          if (!parsed.ok) throw new Error("unreadable backup");
          await run(mine.importArchive(parsed.archive, "human"));
          const { failed } = await run(restoreFiles(mine, parsed.archive.files, QUOTA, bucket));
          expect(failed.map((f) => f.id)).toEqual(
            parsed.archive.files
              .map((f) => f.id)
              .filter((id) => erased.has(`${s.who}/${FILES.findIndex((f) => f === id)}`)),
          );
          for (const file of [0, 1]) {
            const k = key(s.who, file);
            // Every note written here mentions its file, in its history if no longer in its text.
            if (parsed.archive.notes.some((n) => n.id === noteId(s.who, file))) mentioned.add(k);
            if (wasHidden.has(k) && parsed.archive.files.some((f) => f.id === FILES[file])) {
              seen.set(k, day);
              reach("back-by-backup");
            }
          }
        } else {
          const k = key(s.who, s.file);
          const mine = store.forUser(users[s.who]!);
          const id = noteId(s.who, s.file);
          const there = mentioned.has(k);
          if (s.do === "mention" && !there && objects.has(fileKey(users[s.who]!, FILES[s.file]!))) {
            await run(mine.create({ id, title: "Untold", body: `_/api/files/${FILES[s.file]}_` }));
            mentioned.add(k);
            if (wasHidden.has(k)) reach("back-by-note");
          } else if (s.do === "unmention" && there) {
            // By another author: one's own quick edits make one version, and it has no mention.
            await run(mine.update(id, { body: "no more" }, "claude"));
            unmentioned.add(k);
          } else if (s.do === "purge" && there) {
            await run(mine.delete(id));
            await run(mine.purge(id));
            mentioned.delete(k);
            unmentioned.delete(k);
            seen.set(k, day);
          } else if (s.do === "upload") {
            await run(upload(users[s.who]!, FILES[s.file]!));
            seen.set(k, day);
            erased.delete(k);
          } else if (s.do === "erase") {
            const where = fileKey(users[s.who]!, FILES[s.file]!);
            const done = await run(Effect.exit(mine.deleteFile(FILES[s.file]!)));
            const shown = there && !unmentioned.has(k);
            expect(Exit.isSuccess(done)).toBe(objects.has(where) && !shown);
            if (Exit.isFailure(done)) continue;
            // The bucket is left to the clean-up, as when it fails while the file is deleted.
            erased.add(k);
            reach("erased");
          }
        }
        for (const k of mentioned) {
          if (unmentioned.has(k) && day - seen.get(k)! >= 30) reach("kept-by-version");
          seen.set(k, day);
        }
        expect(await run(cleanUpFiles(store, bucket, bucket))).toEqual([true, true, true, true]);

        const backups = await run(listBackups(bucket));
        for (const [u, user] of users.entries()) {
          const open = (await run(store.forUser(user).files)).map(({ id }) => id).toSorted();
          expect(open).toEqual(
            FILES.filter((_, f) => !hidden(key(u, f)) && !erased.has(key(u, f))),
          );
          const listed = new Set(
            backups
              .filter((b) => ownerOfBackup(b) === user)
              .flatMap((b) => {
                const bytes = Bun.gunzipSync(new Uint8Array(objects.get(PREFIX + b.name)!));
                const archive = JSON.parse(new TextDecoder().decode(bytes)) as ExportArchive;
                return archive.files.map(({ id }) => id);
              }),
          );
          for (const [f, id] of FILES.entries()) {
            const there = objects.has(fileKey(user, id));
            if (erased.has(key(u, f))) {
              expect(there).toBe(false);
              continue;
            }
            if (open.includes(id) || listed.has(id)) expect(there).toBe(true);
            if (!hidden(key(u, f))) continue;
            reach("hidden");
            if (!there) reach("deleted");
            else if (listed.has(id) && day - seen.get(key(u, f))! > 426) reach("held-by-backup");
          }
        }
      }
    } finally {
      await dispose();
    }
  },
});
