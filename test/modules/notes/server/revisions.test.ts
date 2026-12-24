import { afterEach, describe, expect, test } from "bun:test";

import { ownerStore, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import type { UserStoreShape } from "@/app/storage/store";
import { REVISION_WINDOW_MS } from "@/modules/notes/storage/revisions";

let fixture: Awaited<ReturnType<typeof testStore>> | undefined;

// A store whose clock the test moves by hand.
async function clockedStore() {
  fixture = await testStore();
  const { run, advance } = fixture;
  const store = <A, E>(f: (store: UserStoreShape) => Effect.Effect<A, E>) =>
    run(Effect.flatMap(ownerStore, f));
  return { store, advance };
}

afterEach(async () => {
  await fixture?.dispose();
  fixture = undefined;
});

const authors = (revs: { author: string }[]) => revs.map((r) => r.author);

describe("revisions", () => {
  test("saves by one author within the window are one revision; later ones start another", async () => {
    const { store, advance } = await clockedStore();
    const n = await store((s) => s.create({ body: "a" }));
    await advance(60_000);
    await store((s) => s.update(n.id, { body: "a\nb" }));
    expect((await store((s) => s.revisions(n.id))).map((r) => r.added)).toEqual([2]);

    await advance(REVISION_WINDOW_MS);
    await store((s) => s.update(n.id, { body: "a\nb\nc" }));
    expect((await store((s) => s.revisions(n.id))).map((r) => [r.added, r.removed])).toEqual([
      [1, 0],
      [2, 0],
    ]);
  });

  test("another author's save starts a revision even inside the window", async () => {
    const { store } = await clockedStore();
    const n = await store((s) => s.create({ body: "a" }));
    await store((s) => s.append(n.id, "b", "claude-code"));
    await store((s) => s.update(n.id, { body: "a\nb\nc" }));
    expect(authors(await store((s) => s.revisions(n.id)))).toEqual([
      "human",
      "claude-code",
      "human",
    ]);
  });

  test("restoring an earlier version keeps what was written just before it", async () => {
    const { store, advance } = await clockedStore();
    const n = await store((s) => s.create({ body: "a" }));
    await advance(REVISION_WINDOW_MS);
    await store((s) => s.update(n.id, { body: "a long text" }));
    await store((s) => s.update(n.id, { body: "a" }));
    // What follows the restore folds into it, as after any edit.
    await store((s) => s.update(n.id, { body: "a and more" }));
    const kept = await store((s) => s.revisions(n.id));
    const bodies = await Promise.all(
      kept.map(async (r) => (await store((s) => s.revision(n.id, r.id))).body),
    );
    expect(bodies).toEqual(["a and more", "a long text", "a"]);
  });

  test("revisions record title and tags; a folded revision recounts against the one before", async () => {
    const { store, advance } = await clockedStore();
    const n = await store((s) => s.create({ body: "x\ny" }));
    await advance(REVISION_WINDOW_MS);
    await store((s) => s.update(n.id, { body: "x\nY", tags: ["A"] }));
    await store((s) => s.update(n.id, { body: "x\nY\nz", tags: ["a", "reference"] }));
    const [latest] = await store((s) => s.revisions(n.id));
    expect(latest).toMatchObject({
      added: 2,
      removed: 1,
      tags: ["a", "reference"],
      title: "x",
    });
    const body = await store((s) => s.latestRevision(n.id));
    expect(Option.map(body, (r) => r.body)).toEqual(Option.some("x\nY\nz"));
  });

  test("latestRevision(until) finds the note as it was at a time", async () => {
    const { store, advance } = await clockedStore();
    const n = await store((s) => s.create({ body: "v1" }));
    const t1 = (await store((s) => s.get(n.id))).updated_at;
    await advance(REVISION_WINDOW_MS);
    await store((s) => s.update(n.id, { body: "v2" }));
    const then = await store((s) => s.latestRevision(n.id, t1));
    expect(Option.map(then, (r) => r.body)).toEqual(Option.some("v1"));
    expect(await store((s) => s.latestRevision(n.id, "2000-01-01T00:00:00.000Z"))).toEqual(
      Option.none(),
    );
  });

  test("the clock the store reads is the one the test moves", async () => {
    const { store, advance } = await clockedStore();
    await advance(1000);
    const n = await store((s) => s.create({ body: "x" }));
    expect(n.created_at).toBe("2026-09-29T10:00:01.000Z");
  });

  // Kinds were retired, but the column stays and follows the tag, so code from before still
  // reads the right kind after a revert.
  test("the retired kind column keeps step with the reference tag, on notes and revisions", async () => {
    const { store, advance } = await clockedStore();
    const n = await store((s) => s.create({ body: "rules", tags: ["reference"] }));
    await advance(REVISION_WINDOW_MS);
    await store((s) => s.update(n.id, { tags: ["seo"] }));
    const kinds = await fixture!.run(
      Effect.flatMap(SqlClient.SqlClient, (sql) =>
        Effect.all([sql`SELECT kind FROM notes`, sql`SELECT kind FROM note_revisions ORDER BY id`]),
      ),
    );
    expect(kinds).toEqual([[{ kind: "note" }], [{ kind: "reference" }, { kind: "note" }]]);
  });
});
