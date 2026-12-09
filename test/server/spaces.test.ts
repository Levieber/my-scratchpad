import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

import type { Note, Space } from "@/shared/domain";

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
  test("returns #space notes ordered pinned first, then latest descendant activity, with accurate counts and optional checklists", async () => {
    // Non-space top-level note must never appear in spaces.
    await create({ title: "Loose scratch", body: "Not a space", tags: ["random"] });

    // Space 1: Blog (unpinned, prose only -> checklist must be null)
    const blog = await create({
      title: "Blog",
      body: "# Blog\n\nDrafts, outlines & published posts\n\n## Queue",
      tags: ["space", "writing"],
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
      tags: ["space", "project"],
    });
    await api(`/api/pins/${launch.id}`, { method: "PUT" });

    // Space 3: Finances (unpinned, older than Blog's nested child)
    const finances = await create({
      title: "Finances",
      body: "# Finances\nMonthly budget & bills",
      tags: ["space", "money"],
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
      tags: ["space"],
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
      tags: ["space", "project"],
      note_count: 0,
      last_activity_at: launch.updated_at,
      checklist: { done: 1, total: 2 },
    });

    expect(spaces[1]).toEqual({
      id: blog.id,
      title: "Blog",
      description: "Drafts, outlines & published posts",
      pinned: false,
      tags: ["space", "writing"],
      note_count: 2,
      last_activity_at: updatedNested.updated_at,
      checklist: null,
    });

    expect(spaces[2]).toEqual({
      id: finances.id,
      title: "Finances",
      description: "Monthly budget & bills",
      pinned: false,
      tags: ["space", "money"],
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
