// The busy workspace every layout check and `bun run screenshots:busy` share (test/e2e/busy-seed.ts):
// that it is as heavy as it says, read back through the API it was written with.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type Busy, seedBusy } from "@test/e2e/busy-seed";
import { type Api, apiOn, type TestServer, testServer } from "@test/support";

import { MAX_PINS } from "@/modules/notes/domain/pins";
import type { Note, Revision, Space, Tag, View } from "@/shared/domain/domain";

describe("the busy workspace", () => {
  let server: TestServer;
  let api: Api;
  let busy: Busy;

  beforeAll(async () => {
    server = await testServer();
    api = apiOn(server.url);
    busy = await seedBusy(api);
  });
  afterAll(() => server.stop());

  const notes = (query: string) => api<Note[]>("GET", `/api/notes?limit=200&${query}`);

  test("10 Spaces, 8 pins and 60 tags or more, in more notes than a page of the list", async () => {
    expect(await api<Space[]>("GET", "/api/spaces")).toHaveLength(10);
    expect(await api<Note[]>("GET", "/api/pins")).toHaveLength(MAX_PINS);
    expect((await api<Tag[]>("GET", "/api/tags")).length).toBeGreaterThanOrEqual(60);
    expect((await notes("")).length).toBeGreaterThan(100);
  });

  test("12 views: one a board of six columns, one a board with a row per Space, both holding notes", async () => {
    const views = await api<View[]>("GET", "/api/views");
    expect(views).toHaveLength(12);
    const named = (name: string) => views.find((v) => v.name === name)!;
    const columns = ["backlog", "todo", "doing", "review", "blocked", "done"];
    for (const name of [busy.board, busy.swimlanes]) {
      const view = named(name);
      expect(view.layout).toBe("board");
      expect(view.options["groupBy"]).toMatchObject({ prefix: "status:", columns });
      const found = await notes(`q=${encodeURIComponent(view.query)}`);
      for (const c of columns)
        expect([c, found.some((n) => n.tags.includes(`status:${c}`))]).toEqual([c, true]);
      // Notes of every Space: a lane each.
      expect(new Set(found.map((n) => n.space_id)).size).toBe(10);
    }
    expect(named(busy.board).options["rowsBy"]).toBeUndefined();
    expect(named(busy.swimlanes).options["rowsBy"]).toBe("space");
  });

  test("a hub with 35 notes or more under it, pages and plain notes, and 20 backlinks or more", async () => {
    const under = await notes(`parent=${busy.hub.id}`);
    expect(under.length).toBeGreaterThanOrEqual(35);
    const pages = under.filter((n) => n.subpages > 0);
    expect(pages.length).toBeGreaterThan(5);
    expect(under.length - pages.length).toBeGreaterThan(10);
    const backlinks = await api<Note[]>("GET", `/api/notes/${busy.hub.id}/backlinks`);
    expect(backlinks.length).toBeGreaterThanOrEqual(20);
  });

  test("a note six pages deep, with 20 revisions or more by more than one author", async () => {
    const above: string[] = [];
    let at = await api<Note>("GET", `/api/notes/${busy.deep.id}`);
    while (at.parent_id) {
      at = await api<Note>("GET", `/api/notes/${at.parent_id}`);
      above.unshift(at.title);
    }
    expect(above).toEqual([...busy.above]);
    expect(above).toHaveLength(6);
    const revisions = await api<Revision[]>("GET", `/api/notes/${busy.deep.id}/revisions`);
    expect(revisions.length).toBeGreaterThanOrEqual(20);
    expect(new Set(revisions.map((r) => r.author)).size).toBeGreaterThan(1);
  });
});
