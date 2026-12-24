import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

import type { Note, Space } from "@/shared/domain/domain";

let server: TestServer;
let api: (path: string, init?: RequestInit) => Promise<Response>;

beforeAll(async () => {
  server = await testServer();
  api = (path, init) => fetch(new URL(path, server.url), init);
});

afterAll(() => server.stop());

const create = async (body: Record<string, unknown>) => {
  const res = await api("/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as Note;
};

describe("GET /api/spaces", () => {
  test("returns kind:space notes ordered pinned first, then latest descendant activity, with accurate counts and optional checklists", async () => {
    // Non-space top-level note must never appear in spaces.
    await create({ title: "Loose scratch", body: "Not a space", tags: ["random"] });
    // A bare #space is an ordinary tag, and its pages have no Space.
    const bare = await create({ title: "Bare tag", body: "Just tagged", tags: ["space"] });
    const under = await create({ title: "Under bare", body: "x", tags: [], parent_id: bare.id });
    expect(bare.space_id).toBeNull();
    expect(under.space_id).toBeNull();

    // Space 1: Blog (unpinned, prose only -> checklist must be null)
    const blog = await create({
      title: "Blog",
      body: "# Blog\n\nDrafts, outlines & published posts\n\n## Queue",
      tags: ["kind:space", "writing"],
    });
    const post = await create({
      title: "Draft post",
      body: "- [ ] Checklist inside child does not fabricate a space checklist",
      parent_id: blog.id,
    });
    const nested = await create({
      title: "Nested outline",
      body: "Deep under Blog",
      parent_id: post.id,
    });

    // Space 2: Launch plan (pinned, has checklist on the space note itself)
    const launch = await create({
      title: "Launch plan",
      body: "# Launch plan\nBeta rollout, press kit & feedback\n- [x] Ship beta\n- [ ] Press kit",
      tags: ["kind:space", "project"],
    });
    await api(`/api/pins/${launch.id}`, { method: "PUT" });

    // Space 3: Finances (unpinned, older than Blog's nested child)
    const finances = await create({
      title: "Finances",
      body: "# Finances\nMonthly budget & bills",
      tags: ["kind:space", "money"],
    });
    const trashedChild = await create({
      title: "Deleted folder",
      body: "Will be deleted",
      parent_id: finances.id,
    });
    await create({
      title: "Orphaned under deleted",
      body: "Under a trashed parent -> not counted under Finances",
      parent_id: trashedChild.id,
    });
    await api(`/api/notes/${trashedChild.id}`, { method: "DELETE" });

    // Space 4: Deleted space must not appear.
    const deletedSpace = await create({
      title: "Old area",
      body: "Deleted",
      tags: ["kind:space"],
    });
    await api(`/api/notes/${deletedSpace.id}`, { method: "DELETE" });

    // Touch Blog's deep descendant so Blog has newer activity than Finances.
    await Bun.sleep(5);
    const updatedNested = (await (
      await api(`/api/notes/${nested.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: "Deep under Blog (edited)" }),
      })
    ).json()) as Note;

    const res = await api("/api/spaces");
    expect(res.status).toBe(200);
    const etag = res.headers.get("etag");
    expect(etag).toBeTruthy();
    const spaces = (await res.json()) as Space[];

    // Launch is pinned so it comes first even though Blog's descendant was edited later.
    expect(spaces.map((s) => s.id)).toEqual([launch.id, blog.id, finances.id]);

    expect(spaces[0]).toEqual({
      id: launch.id,
      title: "Launch plan",
      description: "Beta rollout, press kit & feedback",
      pinned: true,
      tags: ["kind:space", "project"],
      note_count: 0,
      last_activity_at: launch.updated_at,
      checklist: { done: 1, total: 2 },
    });

    expect(spaces[1]).toEqual({
      id: blog.id,
      title: "Blog",
      description: "Drafts, outlines & published posts",
      pinned: false,
      tags: ["kind:space", "writing"],
      note_count: 2,
      last_activity_at: updatedNested.updated_at,
      checklist: null,
    });

    expect(spaces[2]).toEqual({
      id: finances.id,
      title: "Finances",
      description: "Monthly budget & bills",
      pinned: false,
      tags: ["kind:space", "money"],
      note_count: 0,
      last_activity_at: finances.updated_at,
      checklist: null,
    });

    // Conditional polling: If-None-Match returns 304 Not Modified.
    const cached = await api("/api/spaces", { headers: { "if-none-match": etag! } });
    expect(cached.status).toBe(304);
    expect(cached.headers.get("etag")).toBe(etag);
  });
});

describe("a note's Space", () => {
  test("is its nearest Space, itself included, through live pages; the list narrows to one or to none", async () => {
    // A server of its own: these Spaces would change what the test above lists.
    const own = await testServer();
    const call = async (path: string, init?: RequestInit) => {
      const res = await fetch(new URL(path, own.url), init);
      const text = await res.text();
      return { status: res.status, data: text ? JSON.parse(text) : null };
    };
    const make = async (title: string, tags: string[], parent_id?: string) =>
      (
        await call("/api/notes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title, body: title, tags: [...tags, "t"], parent_id }),
        })
      ).data as Note;
    try {
      const launch = await make("Launch", ["kind:space"]);
      const page = await make("Plan", [], launch.id);
      const task = await make("Task", [], page.id);
      const inner = await make("Inner", ["kind:space"], task.id);
      const deep = await make("Deep", [], inner.id);
      const loose = await make("Loose", []);
      const gone = await make("Gone page", [], launch.id);
      const orphan = await make("Orphan", [], gone.id);
      await call(`/api/notes/${gone.id}`, { method: "DELETE" });

      const spaceOf = async (n: Note) => (await call(`/api/notes/${n.id}`)).data.space_id;
      const notes = [launch, page, task, inner, deep, loose, orphan];
      expect(await Promise.all(notes.map(spaceOf))).toEqual([
        launch.id,
        launch.id,
        launch.id,
        inner.id,
        inner.id,
        null,
        null,
      ]);
      const titles = async (query: string) =>
        ((await call(`/api/notes?${query}`)).data as Note[]).map((n) => n.title).toSorted();
      expect(await titles(`tag=t&space=${launch.id}`)).toEqual(["Launch", "Plan", "Task"]);
      expect(await titles("tag=t&space=none")).toEqual(["Loose", "Orphan"]);
      expect((await call(`/api/notes/count?tag=t&space=${inner.id}`)).data).toEqual({ count: 2 });
      expect((await call("/api/notes?space=nope!")).data.error).toBe("invalidParam");
    } finally {
      await own.stop();
    }
  });
});
