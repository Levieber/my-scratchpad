// What people and agents get wrong, and what each client has to say of it: one list for all of them,
// so a mistake can't be told in one place and accepted in silence in another.
import type { Problem } from "@/shared/problems";

export type Client = "api" | "pad" | "mcp" | "app" | "raycast";

/** `told`: with the whole message and every detail. Otherwise, why the client can't meet it. */
type Answer = "told" | { never: string };

export type Mistake = {
  what: string;
  /** The text of a note that has it. */
  body: string;
  says: Partial<Problem> & Pick<Problem, "code" | "message">;
  /** Every client, by type: a row that forgets one doesn't compile. */
  clients: Record<Client, Answer>;
};

const inText: Mistake["clients"] = {
  api: "told",
  pad: "told",
  mcp: "told",
  app: "told",
  raycast: { never: "it has no playground, and shows a note's text as it is written" },
};

const block = (fence: string, ...lines: string[]) => ["```" + fence, ...lines, "```"].join("\n");

export const MISTAKES: readonly Mistake[] = [
  {
    what: "a component's name misspelled",
    body: block("pad-totla", 'query = "#a"'),
    says: {
      code: "componentUnknown",
      message:
        'There is no component "pad-totla", so the block shows as code. Did you mean "pad-total"?',
      suggestion: "pad-total",
      line: 1,
    },
    clients: inText,
  },
  {
    what: "a version no component has",
    body: block("pad-stat v9", 'label = "x"'),
    says: {
      code: "componentVersion",
      message: '"v9" isn\'t a version of pad-stat, so the block shows as code. There are: v1.',
      accepted: ["v1"],
      line: 1,
    },
    clients: inText,
  },
  {
    what: "a field misspelled",
    body: block("pad-view", 'query = "#a"', "limt = 3"),
    says: {
      code: "fieldUnknown",
      message: 'pad-view has no field "limt", so it is ignored. Did you mean "limit"?',
      field: "limt",
      suggestion: "limit",
      line: 3,
    },
    clients: inText,
  },
  {
    what: "a value that isn't one of a field's",
    body: block("pad-view", 'query = "#a"', 'layout = "bord"'),
    says: {
      code: "fieldIgnored",
      message: '"bord" isn\'t a layout. Did you mean "board"?',
      field: "layout",
      suggestion: "board",
      line: 3,
    },
    clients: inText,
  },
  {
    what: "a field that isn't there",
    body: block("pad-stat", 'label = "x"'),
    says: {
      code: "fieldMissing",
      message: 'Missing required field "query".',
      field: "query",
      line: 1,
    },
    clients: inText,
  },
  {
    what: "a second mistake, after the first",
    body: block("pad-stat", "label = 3", "query = 4"),
    says: {
      code: "fieldInvalid",
      message: 'Invalid "query": expected a non-empty string.',
      field: "query",
      line: 3,
    },
    clients: inText,
  },
  {
    what: "a formula that doesn't read",
    body: block("pad-total", 'query = "#a"', 'total = "X = sun(amount)"'),
    says: {
      code: "fieldInvalid",
      message:
        'Invalid "total": expected a formula that reads (There is no function "sun", at character 5).',
      field: "total",
      line: 3,
    },
    clients: inText,
  },
  {
    what: "a search left out of its quotes",
    body: block("pad-stat", 'label = "x"', "query = #a"),
    says: {
      code: "blockSyntax",
      message:
        'In TOML, # starts a comment — quote values containing # (for example, query = "#todo").',
      line: 3,
    },
    clients: inText,
  },
  {
    what: "a component a row can't hold",
    body: block("pad-row", "[[items]]", 'type = "pad-row"'),
    says: {
      code: "componentNested",
      message: "Item 1: pad-row can't nest another pad-row.",
      item: 1,
      line: 3,
    },
    clients: inText,
  },
  {
    what: "a note a block names that isn't there",
    body: block("pad-history", 'property = "rent"', 'from = "Nobody"'),
    says: { code: "blockFailed", message: 'No note is named "Nobody".', line: 1 },
    clients: {
      ...inText,
      app: { never: "it asks the server for each block, which `api` stands for" },
    },
  },
];
