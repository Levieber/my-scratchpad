// A client finds what it hasn't sent by the rules the server searches with.
import { expect } from "bun:test";

import { law } from "@test/laws";
import { ownerStore, testStore } from "@test/support";
import * as Effect from "effect/Effect";
import * as fc from "fast-check";

import { readListQuery } from "@/app/server/http";
import type { UserStoreShape } from "@/app/storage/store";
import { WritingFrom } from "@/modules/access/storage/origin";
import { normTags } from "@/modules/properties/domain/tags";
import { finds } from "@/modules/search/domain/finds";
import type { Note } from "@/shared/domain/domain";

const WORDS = [
  "Café",
  "cafe",
  "coração",
  "well-known",
  "known",
  "don't",
  '27"',
  "a_b",
  "2026-12-20",
  "x",
  "🎉",
  "日本",
  "[[Trip]]",
  "#due",
];
const TAGS = [
  "trip",
  "Trip",
  "status:done",
  "status:open",
  "amount:usd-5",
  "due:2026-12-20",
  "pages:300",
  "two words",
  "kind:reference",
  "kind:space",
  "kind:records",
];
const TOKENS = [
  ...WORDS,
  "CAFÉ",
  "coraca",
  "well",
  "-",
  "!!",
  "trip",
  "status",
  "two",
  "#trip",
  "-#trip",
  "#status:*",
  "-#status:done",
  "#status:done|#trip",
  "#amount<0",
  "#abs(amount)>=5",
  "#due<today",
  "#due<2026-12-21",
  "#pages>=300",
  "author:human",
  "author:agent",
  "-author:agent",
  "client:pwa",
  "-client:pwa",
  "caller:claude-code",
  "-model:some",
  "kind:note",
  "kind:reference",
  "in:page-above-0",
  "in:page-above-1",
  'in:"Page one"',
  "in:nowhere",
];

const text = fc.array(fc.constantFrom(...WORDS), { maxLength: 4 }).map((words) => words.join(" "));
const tags = fc.uniqueArray(fc.constantFrom(...TAGS), { maxLength: 3 });
const TODAY = "2026-12-21";

law("a search finds the same note here as on the server", {
  statement:
    "For a note and the pages above it, a search finds it here when the server's does. Where the pages above aren't known, it says so, or what it says holds whatever they are.",
  authority: "src/modules/notes/storage/note-search.ts, as readListQuery asks it",
  limits:
    "One note under at most two pages. Letters whose accents the index keeps apart (two marks on one letter, as in Vietnamese) may be found here and not there.",
  inputs: fc.record({
    title: text,
    body: text,
    tags,
    author: fc.constantFrom("human", "claude-code"),
    above: fc.array(tags, { maxLength: 2 }),
    searches: fc.array(
      fc.record({
        q: fc.array(fc.constantFrom(...TOKENS), { maxLength: 3 }).map((tokens) => tokens.join(" ")),
        space: fc.constantFrom(null, "none", "page-above-0", "note-itself"),
        records: fc.boolean(),
      }),
      { minLength: 1, maxLength: 20 },
    ),
  }),
  states: ["found", "not-found", "not-known"],
  constructed: [
    {
      name: "by its words, by others, and under a page not known",
      enters: ["found", "not-found", "not-known"],
      input: {
        title: "Café",
        body: "well-known",
        tags: [],
        author: "human",
        above: [[]],
        searches: ["cafe wel", "known cafes", "in:page-above-0"].map((q) => ({
          q,
          space: null,
          records: false,
        })),
      },
    },
  ],
  // Each makes a database of its own, and then searches it many times.
  runs: 20,
  async check({ title, body, tags: given, author, above, searches }, reach) {
    const fixture = await testStore(`${TODAY}T10:00:00.000Z`);
    try {
      const use = <A, E>(read: (store: UserStoreShape) => Effect.Effect<A, E>) =>
        fixture.run(Effect.flatMap(ownerStore, read));
      // From the top down, so `above` is the nearest first.
      let parent_id: string | null = null;
      const pages: Note[] = [];
      for (const [at, its] of above.toReversed().entries()) {
        const id = `page-above-${above.length - 1 - at}`;
        const page: Note = await use((s) =>
          s.create({
            id,
            title: id === "page-above-0" ? "Page one" : "Other",
            body: "",
            tags: its,
            parent_id,
          }),
        );
        pages.unshift(page);
        parent_id = id;
      }
      const from = { client: "pwa", caller: author === "human" ? null : author, model: null };
      const note = await use((s) =>
        s
          .create({ id: "note-itself", title, body, tags: given, parent_id }, author)
          .pipe(Effect.provideService(WritingFrom, from)),
      );
      for (const { q, space, records } of searches) {
        const params = new URLSearchParams({
          q,
          ...(space && { space }),
          ...(records && { records: "true" }),
        });
        const listed = await use((s) => Effect.flatMap(readListQuery(params), s.list));
        const found = listed.some((n) => n.id === "note-itself");
        // As this device holds it: what the server works out from other notes isn't said.
        const here = { ...note, tags: normTags(given), space_id: null, subpages: 0 };
        const asked = { space, records, today: TODAY };
        const said = finds(q, here, { ...asked, above: pages });
        // Two pages above may have a title, and a link names the latest.
        if (said !== undefined) expect({ q, space, said }).toEqual({ q, space, said: found });
        reach(found ? "found" : "not-found");
        const unsure = finds(q, here, { ...asked, above: undefined });
        if (unsure === undefined) reach("not-known");
        else expect({ q, space, said: unsure }).toEqual({ q, space, said: found });
      }
    } finally {
      await fixture.dispose();
    }
  },
});
