// The size that the pictures and the measurements are both asked for: a count that is misread would
// give a small workspace, in which everything looks right and fast.
import { expect, test } from "bun:test";

import { fillWorkspace, sizeOf } from "@scripts/busy-workspace";
import { PLAIN } from "@scripts/note-shape";
import { apiOn, memoryBucket, testServer } from "@test/support";

import type { Note, Tag } from "@/shared/domain/domain";

test("a size is what was asked for, then what a shape says, then what the command wants", () => {
  const like = JSON.stringify({ ...PLAIN, notes: 300 });
  expect(sizeOf({})).toMatchObject({ notes: 0, each: 40 });
  expect(sizeOf({}, 2000)).toMatchObject({ notes: 2000 });
  expect(sizeOf({ like }, 2000)).toMatchObject({ notes: 300 });
  expect(sizeOf({ like, notes: "7", each: "3" })).toMatchObject({ notes: 7, each: 3 });
  for (const wrong of ["", "-1", "1.5", "many"]) {
    expect(sizeOf({ notes: wrong })).toBeNull();
    expect(sizeOf({ each: wrong })).toBeNull();
  }
});

test("each option adds what it counts, and the named notes stay the latest", async () => {
  const server = await testServer({ bucket: memoryBucket().bucket });
  try {
    const api = apiOn(server.url);
    const busy = await fillWorkspace(api, sizeOf({ notes: "60", each: "12" })!);
    const added = (await api<Tag[]>("GET", "/api/tags")).filter(({ tag }) => /^topic-\d/.test(tag));
    // The plain shape gives each of the 60 two tags.
    expect(added.reduce((sum, { count }) => sum + count, 0)).toBe(120);
    expect(await api("GET", "/api/shares")).toHaveLength(12);
    expect((await api("GET", "/api/files")).files).toHaveLength(12);
    expect((await api("GET", "/api/trash")).notes).toHaveLength(12);
    const latest = await api<Note[]>("GET", "/api/notes?limit=100");
    expect(latest.map((note) => note.id)).toContain(busy.deep.id);
    expect(latest.some((note) => note.title.startsWith("Note "))).toBe(false);
  } finally {
    await server.stop();
  }
});
