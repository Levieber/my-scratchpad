// Account isolation stated as a law over the real store: two people act on their own notes and,
// by id, on each other's, and neither ever changes or reads what is the other's.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as fc from "fast-check";

import { Store, type UserStoreShape } from "@/app/storage/store";
import { DEFAULT_OWNER_ID, MEMBER_ROLE_ID } from "@/modules/access/storage/users";
import { ARCHIVE_FORMAT, ARCHIVE_VERSION, parseArchive } from "@/modules/data/domain/archive";

type Who = "ana" | "bia";
const other = (who: Who): Who => (who === "ana" ? "bia" : "ana");

/** The ids an action is aimed at: the actor's own, or the other person's. */
type Target = {
  note: string;
  page: string;
  trashed: string;
  view: string;
  entry: number;
  file: string;
  upload: string;
};
/** `text` names the actor, so an answer holding the other's name read something of theirs. */
type Action = (s: UserStoreShape, on: Target, text: string) => Effect.Effect<unknown, unknown>;

const fileOf = (id: string, name: string) => ({
  id,
  name,
  type: "text/plain",
  bytes: 1,
  sha256: "x",
});

// Everything the store does to one note, view or log entry that is named by its id.
const ACTIONS = {
  read: (s, on) => s.get(on.note),
  readMany: (s, on) => s.getMany([on.note, on.trashed]),
  edit: (s, on, text) => s.update(on.note, { body: text }),
  append: (s, on, text) => s.append(on.note, text),
  replace: (s, on, text) => s.replace(on.note, [{ old: "text", new: text }]),
  moveIt: (s, on) => s.update(on.note, { parent_id: null }),
  createUnder: (s, on, text) => s.create({ title: text, parent_id: on.page }),
  createAs: (s, on, text) => s.create({ id: on.note, title: text }),
  linkTo: (s, on, text) => s.create({ body: `${text} [[${on.note}]] [[${on.page}|there]]` }),
  trash: (s, on) => s.delete(on.note),
  restore: (s, on) => s.restore(on.trashed),
  purge: (s, on) => s.purge(on.trashed),
  pin: (s, on) => s.pin(on.note),
  unpin: (s, on) => s.unpin(on.page),
  share: (s, on) => s.share(on.note, [on.page]),
  shareOf: (s, on) => s.shareOf(on.page),
  renew: (s, on) => s.renewShare(on.page),
  unshare: (s, on) => s.unshare(on.page),
  unshareAlong: (s, on) => s.unshareAlong(on.note),
  linksOf: (s, on) => s.linksOf([{ id: on.page }]).pipe(Effect.map((m) => [...m])),
  links: (s, on) => s.links(on.note),
  backlinks: (s, on) => s.backlinks(on.note),
  renameLinks: (s, on) => s.renameLinks(on.note, "text"),
  history: (s, on) => s.revisions(on.note),
  lastRevision: (s, on) => s.latestRevision(on.note),
  tagHistory: (s, on) => s.tagHistory(on.note),
  under: (s, on) => s.list({ parent: on.page }),
  inPage: (s, on) => s.list({ under: on.page }),
  setView: (s, on, text) => s.updateView(on.view, { query: text }),
  copyView: (s, on) => s.copyView(on.view),
  trashView: (s, on) => s.deleteView(on.view),
  entry: (s, on) => s.activityEntry(on.entry),
  review: (s, on) => s.reviewActivity([on.entry]),
  revert: (s, on) => s.revert([on.entry]),
  logOf: (s, on) => s.activity({ target: on.note }),
  readFile: (s, on) => s.file(on.file),
  replaceFile: (s, on, text) => s.reserveFile(fileOf(on.file, text), 1000),
  finishFile: (s, on) => s.finishFile(fileOf(on.file, "x"), 1000),
  readUpload: (s, on) => s.upload(on.upload),
  addPart: (s, on) => s.recordPart(on.upload, 1),
  losePart: (s, on) => s.forgetParts(on.upload, [0]),
  dropUpload: (s, on) => s.dropUnstoredFile({ id: on.upload, sha256: "x" }),
  dropFile: (s, on) => s.dropUnstoredFile({ id: on.file, sha256: "x" }),
  importOver: (s, on, text) => {
    const parsed = parseArchive({
      format: ARCHIVE_FORMAT,
      version: ARCHIVE_VERSION,
      notes: [{ id: on.note, title: text, body: text, tags: [], parent_id: on.page }],
      views: [{ id: on.view, name: text, query: text }],
      pins: [{ note_id: on.note }],
    });
    return parsed.ok ? s.importArchive(parsed.archive, "human") : Effect.die(parsed);
  },
} satisfies Record<string, Action>;
type ActionName = keyof typeof ACTIONS;
const NAMES = Object.keys(ACTIONS) as ActionName[];

type Step = { by: Who; does: ActionName; to: "own" | "other" };

/** What answers with many things at once, none of them asked for by id. */
const lists = (s: UserStoreShape) =>
  Effect.all([
    s.list({ hideRecords: false, limit: 100 }),
    s.list({ q: "text", limit: 100 }),
    s.tags,
    s.properties,
    s.views,
    s.trashedViews,
    s.trashedNotes,
    s.pins,
    s.shares,
    s.spaces,
    s.templates,
    s.recurring,
    s.activity({ limit: 200 }),
    s.files,
    s.notesNamed(["ana text", "bia text", "ana page", "bia page"]),
  ]);

law<Step[], void, "refused" | "own-changed">("accounts: two people in one database", {
  statement:
    "Whatever one person does, on their own notes, views and log or on the other's by id, everything of the other's stays as it was, their version included, and no answer holds a word of theirs.",
  authority: "docs/architecture.md, Security and access",
  limits:
    "The store alone: which account a request acts for is test/modules/access/server/auth.test.ts and oauth.test.ts. That an id is taken can be learned by creating a note with it.",
  inputs: fc.array(
    fc.record({
      by: fc.constantFrom<Who>("ana", "bia"),
      does: fc.constantFrom(...NAMES),
      to: fc.constantFrom("own" as const, "other" as const, "other" as const),
    }),
    { minLength: 4, maxLength: 16 },
  ),
  runs: 4,
  states: ["refused", "own-changed"],
  constructed: [
    {
      name: "every action aimed at the other's",
      enters: ["refused"],
      input: NAMES.map((does): Step => ({ by: "ana", does, to: "other" })),
    },
    {
      name: "every action on one's own",
      enters: ["own-changed"],
      input: NAMES.map((does): Step => ({ by: "bia", does, to: "own" })),
    },
  ],
  check: async (steps, reach) => {
    const fixture = await testStore();
    try {
      const member = await fixture.run(
        Effect.flatMap(Store, (s) => s.createUser("Bia", MEMBER_ROLE_ID)),
      );
      const users: Record<Who, string> = { ana: DEFAULT_OWNER_ID, bia: member.id };
      const as = <A, E>(who: Who, f: (s: UserStoreShape) => Effect.Effect<A, E>) =>
        fixture.run(Effect.flatMap(Store, (s) => f(s.forUser(users[who]))));

      const setUp = (who: Who) =>
        as(who, (s) =>
          Effect.gen(function* () {
            const page = yield* s.create({ title: `${who} page`, tags: ["kind:space"] });
            const note = yield* s.create({
              title: `${who} text`,
              body: `${who} text [[${who} page]]`,
              tags: [`${who}:1`],
              parent_id: page.id,
            });
            const trashed = yield* s.create({ title: `${who} trashed` });
            yield* s.delete(trashed.id);
            yield* s.pin(page.id);
            yield* s.share(page.id);
            const view = yield* s.createView({ name: `${who} view`, query: who });
            const [entry] = yield* s.activity({ target: note.id });
            // Opaque: a refusal repeats the id it was asked for, which would read as the other's name.
            const file = `f-${page.id}`;
            yield* s.reserveFile(fileOf(file, `${who} file`), 1000);
            yield* s.finishFile(fileOf(file, `${who} file`), 1000);
            const upload = `u-${page.id}`;
            yield* s.reserveFile({ ...fileOf(upload, `${who} upload`), part_bytes: 1 }, 1000);
            yield* s.recordPart(upload, 0);
            const target: Target = {
              file,
              upload,
              note: note.id,
              page: page.id,
              trashed: trashed.id,
              view: view.id,
              entry: entry!.id,
            };
            return target;
          }),
        );
      const targets: Record<Who, Target> = { ana: await setUp("ana"), bia: await setUp("bia") };

      const everything = (who: Who) =>
        as(who, (s) =>
          Effect.all([
            s.exportData({}, { history: true, deleted: true }),
            s.shares,
            s.activity({ limit: 500 }),
            s.files,
            s.fileBytesUsed,
            s.version,
          ]),
        );

      const held = { ana: await everything("ana"), bia: await everything("bia") };
      for (const { by, does, to } of steps) {
        await fixture.advance(1000);
        const target = targets[to === "own" ? by : other(by)];
        const action: Action = ACTIONS[does];
        const outcome = await as(by, (s) => Effect.result(action(s, target, `${by} text`)));

        expect([does, await everything(other(by))]).toEqual([does, held[other(by)]]);
        const seen = [
          outcome._tag === "Success" ? outcome.success : outcome.failure,
          await as(by, lists),
        ];
        expect([does, JSON.stringify(seen)]).not.toEqual([
          does,
          expect.stringMatching(new RegExp(`\\b${other(by)}\\b`)),
        ]);
        // Reading a note hides a page of someone else's, so one stored there would go unseen.
        if (does === "createUnder" && to === "other") expect(outcome._tag).toBe("Failure");
        if (to === "other" && outcome._tag === "Failure") reach("refused");
        const mine = await everything(by);
        if (to === "own" && !Bun.deepEquals(mine, held[by])) reach("own-changed");
        held[by] = mine;
      }
    } finally {
      await fixture.dispose();
    }
  },
});
