// Pure space summary and sorting laws (src/modules/notes/domain/spaces.ts): description extraction,
// checklist detection, activity rollup and ordering must hold for any markdown or space set.
import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { progress } from "@/modules/notes/domain/checklist";
import {
  sortSpaces,
  spaceChecklist,
  spaceDescription,
  summarizeSpace,
} from "@/modules/notes/domain/spaces";
import type { Space } from "@/shared/domain/domain";

const line = fc.oneof(
  fc.constant(""),
  fc.constant("---"),
  fc.constant("```"),
  fc.constant("```pad-view"),
  fc.constant("```ts"),
  fc.string({ maxLength: 30 }).map((s) => `# ${s}`),
  fc.string({ maxLength: 30 }).map((s) => `## ${s}`),
  fc.string({ maxLength: 30 }).map((s) => `- [ ] ${s}`),
  fc.string({ maxLength: 30 }).map((s) => `- [x] ${s}`),
  fc.string({ maxLength: 60 }),
);

const body = fc.array(line, { maxLength: 15 }).map((lines) => lines.join("\n"));

law("spaceDescription: single-line, bounded, never a heading or code fence", {
  statement:
    "For any markdown body, title and positive max length, spaceDescription never throws, returns a single trimmed line of at most max characters, never starts with markdown heading marks, and never duplicates the title alone.",
  authority: "src/modules/notes/domain/spaces.ts",
  limits: "Bodies up to 15 lines, max up to 160.",
  inputs: fc.record({
    body,
    title: fc.string({ maxLength: 40 }),
    max: fc.integer({ min: 10, max: 160 }),
  }),
  runs: 300,
  states: ["empty", "truncated", "skips-heading", "skips-fence"],
  constructed: [
    {
      name: "heading marks under a list marker",
      enters: [],
      input: { body: "- [x] # !", title: "", max: 10 },
    },
    {
      name: "only headings",
      enters: ["empty", "skips-heading"],
      input: { body: "# A\n## B", title: "A", max: 80 },
    },
    {
      name: "code fence before prose",
      enters: ["skips-fence"],
      input: { body: "```pad-view\nquery: #a\n```\nAfter fence", title: "Space", max: 80 },
    },
    {
      name: "long single line",
      enters: ["truncated"],
      input: { body: "a".repeat(200), title: "Title", max: 40 },
    },
  ],
  check: ({ body: b, title, max }, reach) => {
    const desc = spaceDescription(b, title, max);
    expect(desc).not.toContain("\n");
    expect(desc).toBe(desc.trim());
    expect(desc.length).toBeLessThanOrEqual(max);
    expect(desc).not.toMatch(/^#{1,6}\s/);
    if (desc && title.trim()) {
      expect(desc.toLowerCase()).not.toBe(title.trim().toLowerCase());
    }
    if (desc === "") reach("empty");
    if (desc.endsWith("…") && desc.length === max) reach("truncated");
    if (/^\s*#{1,6}\s/m.test(b)) reach("skips-heading");
    if (/^\s*```/m.test(b)) reach("skips-fence");
  },
});

const iso = fc
  .integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2030, 0, 1) })
  .map((ms) => new Date(ms).toISOString());

const spaceArb: fc.Arbitrary<Space> = fc.record({
  id: fc.stringMatching(/^[a-z0-9]{4,10}$/),
  title: fc.string({ minLength: 1, maxLength: 30 }),
  description: fc.string({ maxLength: 60 }),
  pinned: fc.boolean(),
  tags: fc.constant(["kind:space"]),
  note_count: fc.nat({ max: 500 }),
  last_activity_at: iso,
  checklist: fc.option(
    fc.integer({ min: 1, max: 20 }).chain((total) =>
      fc.record({
        done: fc.integer({ min: 0, max: total }),
        total: fc.constant(total),
      }),
    ),
    { nil: null },
  ),
});

law("sortSpaces: pinned first, then most recent activity, idempotent and non-mutating", {
  statement:
    "For any list of spaces, sortSpaces preserves every element, leaves the input untouched, is idempotent, places every pinned space before every unpinned space, and orders equal pin states by last_activity_at descending.",
  authority: "src/modules/notes/domain/spaces.ts",
  limits: "Lists up to 25 spaces.",
  inputs: fc.array(spaceArb, { maxLength: 25 }),
  runs: 300,
  states: ["empty", "mixed-pins", "activity-tie"],
  constructed: [
    { name: "no spaces", enters: ["empty"], input: [] },
    {
      name: "pinned older than unpinned with same-timestamp tie",
      enters: ["mixed-pins", "activity-tie"],
      input: [
        {
          id: "unpinned-new",
          title: "Beta",
          description: "",
          pinned: false,
          tags: ["kind:space"],
          note_count: 1,
          last_activity_at: "2026-10-02T00:00:00.000Z",
          checklist: null,
        },
        {
          id: "pinned-old-b",
          title: "Zoo",
          description: "",
          pinned: true,
          tags: ["kind:space"],
          note_count: 0,
          last_activity_at: "2026-10-01T00:00:00.000Z",
          checklist: null,
        },
        {
          id: "pinned-old-a",
          title: "Alpha",
          description: "",
          pinned: true,
          tags: ["kind:space"],
          note_count: 0,
          last_activity_at: "2026-10-01T00:00:00.000Z",
          checklist: null,
        },
      ],
    },
  ],
  check: (spaces, reach) => {
    const before = spaces.map((s) => s.id);
    const sorted = sortSpaces(spaces);
    expect(spaces.map((s) => s.id)).toEqual(before);
    expect(sorted.map((s) => s.id).toSorted()).toEqual(before.toSorted());
    expect(sortSpaces(sorted)).toEqual(sorted);

    let sawUnpinned = false;
    for (let i = 0; i < sorted.length; i++) {
      const cur = sorted[i]!;
      if (!cur.pinned) sawUnpinned = true;
      else expect(sawUnpinned).toBe(false);
      if (i > 0) {
        const prev = sorted[i - 1]!;
        if (prev.pinned === cur.pinned) {
          expect(prev.last_activity_at >= cur.last_activity_at).toBe(true);
          if (prev.last_activity_at === cur.last_activity_at) reach("activity-tie");
        }
      }
    }
    if (sorted.length === 0) reach("empty");
    if (sorted.some((s) => s.pinned) && sorted.some((s) => !s.pinned)) reach("mixed-pins");
  },
});

law("summarizeSpace: checklist only when the space body has tasks and activity >= updated_at", {
  statement:
    "For any space body and timestamps, checklist is null iff the space note itself has zero markdown tasks, and last_activity_at is always at least both updated_at and max_descendant_updated_at.",
  authority: "src/modules/notes/domain/spaces.ts",
  limits: "Bodies up to 15 lines.",
  inputs: fc.record({
    body,
    updated_at: iso,
    max_descendant_updated_at: fc.option(iso, { nil: null }),
    note_count: fc.nat({ max: 100 }),
    pinned: fc.boolean(),
  }),
  runs: 200,
  states: ["with-checklist", "without-checklist", "descendant-newer"],
  constructed: [
    {
      name: "space with checklist and newer descendant",
      enters: ["with-checklist", "descendant-newer"],
      input: {
        body: "# Launch\n- [x] One\n- [ ] Two",
        updated_at: "2026-10-01T00:00:00.000Z",
        max_descendant_updated_at: "2026-10-02T00:00:00.000Z",
        note_count: 3,
        pinned: false,
      },
    },
    {
      name: "space without checklist",
      enters: ["without-checklist"],
      input: {
        body: "# Blog\nJust prose",
        updated_at: "2026-10-01T00:00:00.000Z",
        max_descendant_updated_at: null,
        note_count: 0,
        pinned: false,
      },
    },
  ],
  check: ({ body: b, updated_at, max_descendant_updated_at, note_count, pinned }, reach) => {
    const out = summarizeSpace({
      id: "space-1",
      title: "Space",
      body: b,
      tags: ["kind:space"],
      updated_at,
      pinned,
      note_count,
      max_descendant_updated_at,
    });
    const expectedProgress = progress(b);
    expect(out.checklist).toEqual(expectedProgress.total > 0 ? expectedProgress : null);
    expect(spaceChecklist(b)).toEqual(out.checklist);
    expect(out.last_activity_at >= updated_at).toBe(true);
    if (max_descendant_updated_at) {
      expect(out.last_activity_at >= max_descendant_updated_at).toBe(true);
      if (max_descendant_updated_at > updated_at) reach("descendant-newer");
    }
    if (out.checklist) reach("with-checklist");
    else reach("without-checklist");
  },
});
