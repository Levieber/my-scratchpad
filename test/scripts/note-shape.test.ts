// What a person hands over so that an agent can measure on notes like theirs: it has to say nothing
// of what is in them, and the made-up notes have to come out the same shape.
import { expect, test } from "bun:test";

import { addNotes, type NoteShape, shapeOf } from "@scripts/note-shape";
import { apiOn, testServer } from "@test/support";

import { parseArchive } from "@/modules/data/domain/archive";

const SHAPE: NoteShape = {
  notes: 40,
  tags: 6,
  bodyLength: [20, 50, 120, 400, 900, 2000, 9000],
  tagsEach: [0, 1, 1, 2, 3, 4, 5],
  linksEach: [0, 0, 1, 2, 4, 6, 9],
  tasksEach: [0, 0, 0, 1, 2, 3, 8],
};

test("made-up notes have the shape they were asked for, and a shape is only numbers", async () => {
  const server = await testServer();
  try {
    await addNotes(apiOn(server.url), SHAPE.notes, SHAPE);
    const res = await fetch(new URL("/api/export", server.url));
    const parsed = parseArchive(await res.json());
    if (!parsed.ok) throw new Error("the export can't be read");
    const shape = shapeOf(parsed.archive);

    const { bodyLength, ...counts } = shape;
    const { bodyLength: asked, ...countsAsked } = SHAPE;
    expect(counts).toEqual(countsAsked);
    // The last word, or the links and tasks alone, can go a little past it.
    for (const [i, length] of bodyLength.entries()) {
      expect(length).toBeGreaterThanOrEqual(asked[i]!);
      expect(length).toBeLessThan(asked[i]! + 150);
    }
    expect(Object.values(shape).flat().every(Number.isInteger)).toBe(true);
  } finally {
    await server.stop();
  }
});
