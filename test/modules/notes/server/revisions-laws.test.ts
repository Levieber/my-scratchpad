// A note's history stated as a law over the real store: what is kept of a run of saves by a
// person and two agents, and that the activity log tells the same story.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { ownerStore, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as fc from "fast-check";

import type { UserStoreShape } from "@/app/storage/store";

const MINUTE = 60 * 1000;
const WINDOW = 5 * MINUTE;

const AUTHORS = ["human", "claude-code", "codex"] as const;
type Author = (typeof AUTHORS)[number];
type Op =
  | { do: "save"; by: Author; text: string }
  | { do: "move"; by: Author; to: "page" | "top" }
  | { do: "wait"; ms: number };

type State = "folded" | "new-author" | "after-window" | "went-back" | "no-change" | "moved";

const by = fc.constantFrom<Author>("human", "human", "claude-code", "codex");
const op: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 7,
    // Few texts, so saves often come back to one the note held before.
    arbitrary: fc.record({
      do: fc.constant("save" as const),
      by,
      text: fc.constantFrom("one", "two", "one\ntwo", "three"),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      do: fc.constant("move" as const),
      by,
      to: fc.constantFrom("page" as const, "top" as const),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constant("wait" as const),
      ms: fc.constantFrom(MINUTE, WINDOW - 1, WINDOW, 6 * MINUTE),
    }),
  },
);

const save = (author: Author, text: string): Op => ({ do: "save", by: author, text });
const wait = (ms: number): Op => ({ do: "wait", ms });

type Kept = { author: string; body: string; at: number };

law<Op[], void, State>("history: what a run of saves keeps", {
  statement:
    "One author's saves less than five minutes apart are one revision, holding the last; any other save starts a new one, so what one author wrote is never folded into another's. So does a save that goes back to a text the history holds, so restoring one loses nothing. The latest revision is the note as it is, and each revision has one entry in the activity log, by the same author at the same time.",
  authority: "src/modules/notes/storage/revisions.ts; docs/architecture.md, History and undoing",
  limits:
    "Every save comes from the same client: one from elsewhere also starts a revision (test/modules/activity/server/origin.test.ts).",
  inputs: fc.array(op, { minLength: 3, maxLength: 16 }),
  runs: 10,
  states: ["folded", "new-author", "after-window", "went-back", "no-change", "moved"],
  constructed: [
    {
      name: "quick saves fold, and another author's doesn't",
      enters: ["folded", "new-author", "no-change"],
      input: [
        save("human", "one"),
        save("human", "two"),
        save("claude-code", "three"),
        save("claude-code", "three"),
        save("human", "one"),
      ],
    },
    {
      name: "the window ends at five minutes",
      enters: ["folded", "after-window"],
      input: [
        save("human", "one"),
        wait(WINDOW - 1),
        save("human", "two"),
        wait(WINDOW),
        save("human", "one"),
      ],
    },
    {
      name: "going back to an earlier text keeps the text it left, and a move made meanwhile stays",
      enters: ["went-back", "moved"],
      input: [
        wait(6 * MINUTE),
        save("human", "one"),
        { do: "move", by: "human", to: "page" },
        save("human", "start"),
      ],
    },
  ],
  check: async (ops, reach) => {
    const fixture = await testStore();
    try {
      const store = <A, E>(f: (s: UserStoreShape) => Effect.Effect<A, E>) =>
        fixture.run(Effect.flatMap(ownerStore, f));
      const page = (await store((s) => s.create({ title: "Page" }))).id;
      const { id, updated_at } = await store((s) => s.create({ title: "Note", body: "start" }));
      let version = Date.parse(updated_at);
      let clock = version;
      let under: "page" | "top" = "top";
      const kept: Kept[] = [{ author: "human", body: "start", at: version }];

      for (const step of ops) {
        if (step.do === "wait") {
          await fixture.advance(step.ms);
          clock += step.ms;
          continue;
        }
        if (step.do === "move") {
          await store((s) =>
            s.update(id, { parent_id: step.to === "page" ? page : null }, step.by),
          );
          if (step.to === under) continue;
          under = step.to;
          version = Math.max(clock, version + 1);
          reach("moved");
        } else {
          const body = (await store((s) => s.get(id))).body;
          await store((s) => s.update(id, { body: step.text }, step.by));
          if (step.text === body) reach("no-change");
          else {
            // A write is always later than the one before it, by a millisecond at least.
            version = Math.max(clock, version + 1);
            const last = kept.at(-1)!;
            const soon = version - last.at < WINDOW;
            const back = kept.some((k) => k.body === step.text);
            if (last.author === step.by && soon) {
              if (!back) kept.pop();
              kept.push({ author: step.by, body: step.text, at: version });
              reach(back ? "went-back" : "folded");
            } else {
              kept.push({ author: step.by, body: step.text, at: version });
              reach(last.author === step.by ? "after-window" : "new-author");
            }
          }
        }

        const listed = (await store((s) => s.revisions(id, { limit: 500 }))).toReversed();
        const bodies = await Promise.all(
          listed.map((r) => store((s) => s.revision(id, r.id)).then((full) => full.body)),
        );
        expect(
          listed.map((r, i) => ({
            author: r.author,
            body: bodies[i],
            at: Date.parse(r.updated_at),
          })),
        ).toEqual(kept);
        const note = await store((s) => s.get(id));
        expect([note.body, note.parent_id]).toEqual([
          kept.at(-1)!.body,
          under === "page" ? page : null,
        ]);

        const entries = (await store((s) => s.activity({ target: id, limit: 500 }))).filter(
          (e) => e.detail?.revision_id !== undefined,
        );
        expect(
          entries
            .map((e) => [e.detail!.revision_id!, e.author, e.created_at] as const)
            .toSorted((a, b) => a[0] - b[0]),
        ).toEqual(listed.map((r) => [r.id, r.author, r.updated_at] as const));
      }
    } finally {
      await fixture.dispose();
    }
  },
});
