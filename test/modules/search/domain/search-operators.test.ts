import { expect, test } from "bun:test";

import { type ParsedQuery, parseQuery } from "@/modules/search/domain/query";
import { SEARCH_OPERATORS } from "@/modules/search/domain/search-operators";

/** Every part of a parsed query but its words: one added to the parser doesn't compile until it is here. */
const PARTS = {
  tags: true,
  anyTags: true,
  notTags: true,
  in: true,
  author: true,
  client: true,
  caller: true,
  model: true,
  notAuthors: true,
  notClients: true,
  notCallers: true,
  notModels: true,
} satisfies Record<Exclude<keyof ParsedQuery, "text">, true>;

test.each(SEARCH_OPERATORS.map((o) => [o.example, o.reads] as const))(
  "%s is read as an operator, not as words",
  (example, reads) => {
    const parsed = parseQuery(example);
    expect(parsed.text).toBe("");
    expect(parsed[reads]?.length).toBeGreaterThan(0);
  },
);

test("every operator the parser reads is documented", () => {
  const documented = new Set<string>(SEARCH_OPERATORS.map((o) => o.reads));
  expect(Object.keys(PARTS).filter((part) => !documented.has(part))).toEqual([]);
});
