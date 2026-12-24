// The search operators, as documentation shows them: each with an example the parser reads.
// test/modules/search/domain/search-operators.test.ts holds the list to what `parseQuery` answers, both ways.
import { RANGES } from "@/modules/properties/domain/properties";

import type { ParsedQuery } from "./query";

type Operator = {
  readonly example: string;
  /** The part of a parsed query it fills in. */
  readonly reads: Exclude<keyof ParsedQuery, "text">;
  readonly meaning: string;
};

/** `a`, `b`: each as code. */
export const asCode = (words: readonly string[]) => words.map((word) => `\`${word}\``).join(", ");

export const SEARCH_OPERATORS = [
  {
    example: "#todo",
    reads: "tags",
    meaning: "notes with this tag; write several tags to require them all",
  },
  { example: "#urgent|#today", reads: "anyTags", meaning: "notes with either tag" },
  { example: "#status:*", reads: "anyTags", meaning: "any value of a property" },
  {
    example: "#pages>=300",
    reads: "anyTags",
    meaning:
      "a property compared (`<`, `<=`, `>`, `>=`) with a number, which fits money in any currency",
  },
  {
    example: "#amount<brl-100",
    reads: "anyTags",
    meaning: "compared with money, in that currency alone",
  },
  { example: "#due<2026-12-20", reads: "anyTags", meaning: "compared with a date" },
  { example: "#due<today", reads: "anyTags", meaning: "before today: what is overdue" },
  {
    example: "#due<=7d",
    reads: "anyTags",
    meaning: "up to seven days from today; `-7d` is seven days ago",
  },
  {
    example: "#date:this-month",
    reads: "anyTags",
    meaning: `a date in a range: ${asCode(RANGES)}`,
  },
  {
    example: "#abs(amount)>=100",
    reads: "anyTags",
    meaning: "a number or money by its size, whatever its sign; `=` works here too",
  },
  {
    example: 'in:"Project X"',
    reads: "in",
    meaning: "the notes under a page, at any depth, by the page's title or id",
  },
  {
    example: "author:human",
    reads: "author",
    meaning: "who created the note: `human`, `agent` (anyone who isn't the human) or a name",
  },
  {
    example: "client:mcp",
    reads: "client",
    meaning: "the client it was created through, such as `pwa`, `pad` or `mcp`",
  },
  {
    example: "caller:claude-code",
    reads: "caller",
    meaning: "the program that created it",
  },
  {
    example: "model:claude-opus-5-5",
    reads: "model",
    meaning: "the AI model that created it",
  },
  { example: "-#log", reads: "notTags", meaning: "without a tag, or a property's condition" },
  { example: "-author:human", reads: "notAuthors", meaning: "not by this author" },
  { example: "-client:mcp", reads: "notClients", meaning: "not through this client" },
  { example: "-caller:claude-code", reads: "notCallers", meaning: "not by this program" },
  { example: "-model:claude-opus-5-5", reads: "notModels", meaning: "not by this model" },
] as const satisfies readonly Operator[];

export type OperatorExample = (typeof SEARCH_OPERATORS)[number]["example"];
