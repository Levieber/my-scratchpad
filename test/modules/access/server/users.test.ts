// Multi-user isolation across store.forUser(id), HTTP credentials, per-user poll versions,
// per-user backups, and deterministic import ID remapping with [[id]] link rewriting.
import { afterEach, describe, expect, test } from "bun:test";

import { memoryBucket, type TestServer, testServer, testStore } from "@test/support";
import * as Effect from "effect/Effect";

import { Store } from "@/app/storage/store";
import { ADMIN_SCOPES, MEMBER_SCOPES, outranks } from "@/modules/access/domain/scopes";
import { ADMIN_ROLE_ID, DEFAULT_OWNER_ID, MEMBER_ROLE_ID } from "@/modules/access/storage/users";
import { parseArchive } from "@/modules/data/domain/archive";
import { listBackups, prune, takeBackup } from "@/modules/data/server/backups";
import { LINK_HEADER } from "@/shared/domain/pages";

let server: TestServer | undefined;
let storeFixture: Awaited<ReturnType<typeof testStore>> | undefined;

afterEach(async () => {
  await server?.stop();
  server = undefined;
  await storeFixture?.dispose();
  storeFixture = undefined;
});

async function twoUsers() {
  storeFixture = await testStore("2026-12-20T12:00:00.000Z");
  const run = storeFixture.run;
  const alice = await run(Effect.flatMap(Store, (s) => s.createUser("Alice", MEMBER_ROLE_ID)));
  const bob = await run(Effect.flatMap(Store, (s) => s.createUser("Bob", MEMBER_ROLE_ID)));
  const withStore = <A, E>(
    userId: string,
    f: (u: ReturnType<Store["Service"]["forUser"]>) => Effect.Effect<A, E>,
  ) => run(Effect.flatMap(Store, (s) => f(s.forUser(userId))));
  return { run, advance: storeFixture.advance, alice, bob, withStore };
}

describe("store.forUser isolation", () => {
  test("keeps notes, search, tags, properties, spaces, templates, and recurring strictly separate", async () => {
    const { alice, bob, withStore } = await twoUsers();
    const space = await withStore(alice.id, (u) =>
      u.create({ title: "Alice Space", tags: ["kind:space"] }),
    );
    const note = await withStore(alice.id, (u) =>
      u.create({
        title: "Secret alpha",
        body: "unique-alpha-word",
        tags: ["alpha", "amount:usd-10"],
        parent_id: space.id,
      }),
    );
    await withStore(alice.id, (u) =>
      u.create({ title: "Daily", tags: ["kind:template", "every:1d", "next:2026-12-20"] }),
    );
    await withStore(bob.id, (u) =>
      u.create({ title: "Bob note", body: "bob-body", tags: ["beta"] }),
    );

    expect(await withStore(bob.id, (u) => u.list())).toHaveLength(1);
    expect(await withStore(bob.id, (u) => u.list({ q: "unique-alpha-word" }))).toEqual([]);
    expect(await withStore(bob.id, (u) => u.count())).toBe(1);
    expect((await withStore(bob.id, (u) => u.tags)).map((t) => t.tag)).toEqual(["beta"]);
    expect(await withStore(bob.id, (u) => u.properties)).toEqual([]);
    expect(await withStore(bob.id, (u) => u.spaces)).toEqual([]);
    expect(await withStore(bob.id, (u) => u.templates)).toEqual([]);
    expect(await withStore(bob.id, (u) => u.recurring)).toEqual([]);
    expect(await withStore(bob.id, (u) => u.runRecurring("UTC"))).toEqual([]);

    const missing = await withStore(bob.id, (u) => Effect.flip(u.get(note.id)));
    expect(missing._tag).toBe("NoteNotFound");
    const cannotDelete = await withStore(bob.id, (u) => Effect.flip(u.delete(note.id)));
    expect(cannotDelete._tag).toBe("NoteNotFound");
    const cannotParent = await withStore(bob.id, (u) =>
      Effect.flip(u.create({ title: "Hijack", parent_id: space.id })),
    );
    expect(cannotParent._tag).toBe("InvalidParent");
  });

  test("allows identical view names per user and isolates pins, shares, trash, activity, and revert", async () => {
    const { alice, bob, withStore } = await twoUsers();
    const aliceView = await withStore(alice.id, (u) =>
      u.createView({ name: "Inbox", query: "#inbox" }),
    );
    const bobView = await withStore(bob.id, (u) => u.createView({ name: "Inbox", query: "#bob" }));
    expect(aliceView.id).not.toBe(bobView.id);

    const aNote = await withStore(alice.id, (u) => u.create({ title: "A note" }));
    await withStore(alice.id, (u) => u.pin(aNote.id));
    const aShare = await withStore(alice.id, (u) => u.share(aNote.id));
    const aActivity = await withStore(alice.id, (u) => u.activity());
    expect(aActivity.length).toBeGreaterThan(0);

    expect(await withStore(bob.id, (u) => u.views)).toEqual([bobView]);
    expect(await withStore(bob.id, (u) => u.pins)).toEqual([]);
    expect(await withStore(bob.id, (u) => u.shares)).toEqual([]);
    expect(await withStore(bob.id, (u) => u.activityCount())).toBe(1); // bobView create only
    expect(
      await withStore(bob.id, (u) => Effect.flip(u.activityEntry(aActivity[0]!.id))),
    ).toMatchObject({
      _tag: "ActivityNotFound",
    });
    expect(await withStore(bob.id, (u) => Effect.flip(u.revert([aActivity[0]!.id])))).toMatchObject(
      {
        _tag: "ActivityNotFound",
      },
    );
    expect(await withStore(bob.id, (u) => Effect.flip(u.deleteView(aliceView.id)))).toMatchObject({
      _tag: "ViewNotFound",
    });
    expect(await withStore(bob.id, (u) => Effect.flip(u.renewShare(aNote.id)))).toMatchObject({
      _tag: "NoteNotFound",
    });
    expect(await withStore(bob.id, (u) => Effect.flip(u.unshare(aNote.id)))).toMatchObject({
      _tag: "NoteNotFound",
    });
    expect(aShare.share.token.length).toBeGreaterThan(20);
  });

  test("per-user poll version only moves for the user whose data changed", async () => {
    const { alice, bob, withStore } = await twoUsers();
    const aBefore = await withStore(alice.id, (u) => u.version);
    const bBefore = await withStore(bob.id, (u) => u.version);

    await withStore(bob.id, (u) => u.create({ title: "Bob writes" }));

    expect(await withStore(alice.id, (u) => u.version)).toBe(aBefore);
    expect(await withStore(bob.id, (u) => u.version)).not.toBe(bBefore);
  });

  test("colliding note IDs on import remap deterministically, rewrite [[id]] links, and stay idempotent", async () => {
    const { run, alice, bob, withStore } = await twoUsers();
    const targetId = "sharednote1";
    const childId = "sharedchild1";
    await withStore(alice.id, (u) => u.create({ id: targetId, title: "Alice original" }));
    await withStore(alice.id, (u) => u.create({ id: childId, title: "Alice child" }));

    const parsed = parseArchive({
      format: "pad-export",
      version: 1,
      exported_at: "2026-12-20T12:00:00.000Z",
      notes: [
        {
          id: targetId,
          title: "Bob root",
          body: `See [[${childId}|Child]] and [[${childId}]]`,
          tags: [],
          author: "human",
          created_at: "2026-12-20T12:00:00.000Z",
          updated_at: "2026-12-20T12:00:00.000Z",
          parent_id: null,
        },
        {
          id: childId,
          title: "Bob child",
          body: `Back to [[${targetId}|Root]]`,
          tags: [],
          author: "human",
          created_at: "2026-12-20T12:00:00.000Z",
          updated_at: "2026-12-20T12:00:00.000Z",
          parent_id: targetId,
        },
      ],
      views: [],
      pins: [],
    });
    if (!parsed.ok) throw new Error(parsed.message);

    const first = await withStore(bob.id, (u) => u.importArchive(parsed.archive, "human"));
    expect(first.created).toBe(2);
    expect(first.skipped).toBe(0);

    const bobNotes = await withStore(bob.id, (u) => u.list());
    const bobRoot = bobNotes.find((n) => n.title === "Bob root")!;
    const bobChild = bobNotes.find((n) => n.title === "Bob child")!;
    expect(bobRoot.id).not.toBe(targetId);
    expect(bobChild.id).not.toBe(childId);
    expect(bobChild.parent_id).toBe(bobRoot.id);
    expect(bobRoot.body).toBe(`See [[${bobChild.id}|Child]] and [[${bobChild.id}]]`);
    expect(bobChild.body).toBe(`Back to [[${bobRoot.id}|Root]]`);

    // Importing the same archive again into Bob's account creates nothing new.
    const second = await withStore(bob.id, (u) => u.importArchive(parsed.archive, "human"));
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(2);

    // Alice's notes stay untouched.
    expect((await withStore(alice.id, (u) => u.get(targetId))).title).toBe("Alice original");

    // Nor once her account is gone, which frees the ids the archive asks for.
    await run(Effect.flatMap(Store, (s) => s.removeUser(alice.id, { purge: true })));
    const third = await withStore(bob.id, (u) => u.importArchive(parsed.archive, "human"));
    expect([third.created, third.skipped]).toEqual([0, 2]);
  });
});

test("what names a note by its id still finds it when another account has that id", async () => {
  const { alice, bob, withStore } = await twoUsers();
  const block = (page: string) =>
    `Example: in:${page}\n\n\`\`\`pad-view\nquery = "in:${page} #open"\n\`\`\`\n\n\`\`\`pad-form\ninto = "${page}"\n\`\`\``;
  await withStore(alice.id, (u) => u.create({ id: "LogPage001", title: "Log" }));
  await withStore(alice.id, (u) =>
    u.create({
      title: "Daily",
      body: block("LogPage001"),
      tags: ["kind:template", "every:1d", "next:2027-01-01", "into:LogPage001"],
    }),
  );
  await withStore(alice.id, (u) => u.createView({ name: "Logs", query: "in:LogPage001 -#done" }));
  const parsed = parseArchive({
    format: "pad-export",
    version: 2,
    ...(await withStore(alice.id, (u) => u.exportData({}, { history: true }))),
  });
  if (!parsed.ok) throw new Error(parsed.message);
  await withStore(bob.id, (u) => u.importArchive(parsed.archive, "human"));

  const notes = await withStore(bob.id, (u) => u.list());
  const page = notes.find((n) => n.title === "Log")!;
  expect(page.id).not.toBe("LogPage001");
  // Outside a block it is text, which stays as written.
  expect(notes.find((n) => n.title === "Daily")!.body).toBe(
    block(page.id).replace(`Example: in:${page.id}`, "Example: in:LogPage001"),
  );
  expect((await withStore(bob.id, (u) => u.views)).map((v) => v.query)).toEqual([
    `in:${page.id} -#done`,
  ]);
  const [rule] = await withStore(bob.id, (u) => u.recurring);
  expect(rule).toMatchObject({ target: { id: page.id }, problems: [] });
});

describe("per-user backups", () => {
  test("backs up every user separately and prunes per user without deleting another user's backup", async () => {
    const { run, advance, alice, withStore } = await twoUsers();
    await withStore(DEFAULT_OWNER_ID, (u) => u.create({ title: "Owner note" }));
    await withStore(alice.id, (u) => u.create({ title: "Alice note" }));
    const { bucket, objects } = memoryBucket();

    await run(Effect.flatMap(Store, (s) => takeBackup(s, bucket)));
    const first = await run(listBackups(bucket));
    expect(first.some((b) => b.name.startsWith(`pad-${DEFAULT_OWNER_ID}-`))).toBe(true);
    expect(first.some((b) => b.name.startsWith(`pad-${alice.id}-`))).toBe(true);

    // Advance 1 day and write a new backup for Alice only, verifying pruning groups per user.
    await advance(24 * 60 * 60 * 1000);
    const ownerBackup = [...objects.keys()].find((k) => k.includes(`pad-${DEFAULT_OWNER_ID}-`))!;
    const kept = await run(prune(bucket));
    expect(kept).not.toContain(ownerBackup);
    expect(objects.has(ownerBackup)).toBe(true);
  });
});

describe("share links across users", () => {
  test("a public share link resolves its note and embeds inside its owner's account only", async () => {
    server = await testServer();
    const { owner, aliceUser, noteToken } = await server.run(
      Effect.gen(function* () {
        const s = yield* Store;
        const createdAlice = yield* s.createUser("Alice", MEMBER_ROLE_ID);
        const ownerStore = s.forUser(DEFAULT_OWNER_ID);
        const aliceStore = s.forUser(createdAlice.id);
        yield* ownerStore.create({ title: "Owner secret", tags: ["secret"] });
        const aliceNote = yield* aliceStore.create({
          title: "Alice public",
          body: '```pad-view\nquery: "#secret"\n```',
          tags: ["secret"],
        });
        yield* aliceStore.create({ title: "Alice secret", tags: ["secret"] });
        const { share } = yield* aliceStore.share(aliceNote.id);
        return { owner: ownerStore, aliceUser: aliceStore, noteToken: share.token };
      }),
    );

    const res = await fetch(new URL("/api/shared/note", server.url), {
      headers: { [LINK_HEADER]: noteToken },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { title: string; views?: { notes: { title: string }[] }[] };
    expect(body.title).toBe("Alice public");
    const titles = (body.views ?? []).flatMap((v) => v.notes.map((n) => n.title));
    expect(titles).not.toContain("Owner secret");
    expect(owner.userId).toBe(DEFAULT_OWNER_ID);
    expect(aliceUser.userId).not.toBe(DEFAULT_OWNER_ID);
  });
});

describe("roles and rank", () => {
  test("seeds admin above member, resolves scopes from role, and supports custom rankable roles", async () => {
    const { run, alice } = await twoUsers();
    const ownerRole = await run(Effect.flatMap(Store, (s) => s.roleOf(DEFAULT_OWNER_ID)));
    const aliceRole = await run(Effect.flatMap(Store, (s) => s.roleOf(alice.id)));
    expect(ownerRole._tag).toBe("Some");
    expect(aliceRole._tag).toBe("Some");
    if (ownerRole._tag === "Some" && aliceRole._tag === "Some") {
      expect(outranks(ownerRole.value.position, aliceRole.value.position)).toBe(true);
      expect(outranks(aliceRole.value.position, ownerRole.value.position)).toBe(false);
      expect(outranks(aliceRole.value.position, aliceRole.value.position)).toBe(false);
      expect(ownerRole.value.id).toBe(ADMIN_ROLE_ID);
      expect(new Set(ownerRole.value.scopes)).toEqual(new Set(ADMIN_SCOPES));
      expect(aliceRole.value.id).toBe(MEMBER_ROLE_ID);
      expect(new Set(aliceRole.value.scopes)).toEqual(new Set(MEMBER_SCOPES));
    }

    const custom = await run(
      Effect.flatMap(Store, (s) =>
        s.createRole({ name: "Helper", position: 50, scopes: ["notes:read:self"] }),
      ),
    );
    expect(outranks(100, custom.position)).toBe(true);
    expect(outranks(custom.position, 10)).toBe(true);
    const ordered = await run(Effect.flatMap(Store, (s) => s.roles));
    expect(ordered.map((r) => r.name)).toEqual(["Admin", "Helper", "Member"]);
  });
});
