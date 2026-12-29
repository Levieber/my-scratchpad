// What someone's notes are like, in numbers, so that a measurement can make up notes like them
// (scripts/measure.ts) without anyone reading what they say: how many there are, how long, and how
// many tags, links and tasks each has.
import type { Api } from "@test/support";
import * as Schema from "effect/Schema";

import type { Archive } from "@/modules/data/domain/archive";
import { tasks } from "@/modules/notes/domain/checklist";
import { noteLinks } from "@/modules/notes/domain/links";

/** Where in the notes, put in order, each number of a `Spread` is read: the median is the third. */
const POINTS = [0, 0.25, 0.5, 0.75, 0.9, 0.99, 1];
const placeOf = (point: number, size: number) => Math.floor(point * (size - 1));
const Spread = Schema.Array(Schema.Natural).check(Schema.isMinLength(POINTS.length));

export const NoteShape = Schema.Struct({
  notes: Schema.Natural,
  /** How many different tags there are. */
  tags: Schema.Natural,
  bodyLength: Spread,
  tagsEach: Spread,
  linksEach: Spread,
  tasksEach: Spread,
});
export type NoteShape = typeof NoteShape.Type;

const every = (n: number) => POINTS.map(() => n);

/** Each links to the one before and to one that isn't there, and has a task. */
export const PLAIN: NoteShape = {
  notes: 2000,
  tags: 50,
  bodyLength: every(60),
  tagsEach: every(2),
  linksEach: every(2),
  tasksEach: every(1),
};

export function shapeOf({ notes }: Pick<Archive, "notes">): NoteShape {
  const spread = (count: (note: Archive["notes"][number]) => number) => {
    const counts = notes.map(count).toSorted((a, b) => a - b);
    return POINTS.map((point) => counts[placeOf(point, counts.length)] ?? 0);
  };
  return {
    notes: notes.length,
    tags: new Set(notes.flatMap((note) => note.tags ?? [])).size,
    bodyLength: spread((note) => (note.body ?? "").length),
    tagsEach: spread((note) => (note.tags ?? []).length),
    linksEach: spread((note) => noteLinks(note.body ?? "").length),
    tasksEach: spread((note) => tasks(note.body ?? "").length),
  };
}

/** Makes up `size` notes of this shape: a longer one has more of everything, and they are mixed. */
export async function addNotes(api: Api, size: number, shape: NoteShape) {
  for (let i = 0; i < size; i++) {
    const place = (i * 7919) % size;
    const here = POINTS.findLastIndex((point) => placeOf(point, size) <= place);
    const list = <T>(counts: readonly number[], one: (n: number) => T) =>
      Array.from({ length: counts[here]! }, (_, n) => one(n));
    const lines = [
      ...list(shape.tasksEach, (n) => `- [ ] Step ${n}`),
      ...list(shape.linksEach, (n) =>
        n > 0 && n === shape.linksEach[here]! - 1 ? `[[Missing ${i}]]` : `[[Note ${i - 1 - n}]]`,
      ),
    ];
    let body = lines.join("\n");
    for (let word = i; body.length < shape.bodyLength[here]!; word += 13)
      body += ` word${word % 500}`;
    await api("POST", "/api/notes", {
      title: `Note ${i}`,
      body,
      tags: list(shape.tagsEach, (n) => `topic-${(i + n) % Math.max(shape.tags, 1)}`),
    });
  }
}
