// What people and agents get wrong, and what each client has to say of it: one list for all of them,
// so a mistake can't be told in one place and accepted in silence in another.
import type { Api } from "@integrations/apps/raycast/src/helpers/client";

import type { Note, NoteInput, RecurringRule } from "@/shared/domain/domain";
import type { ErrorBody } from "@/shared/domain/errors";
import type { Problem, ProblemCode } from "@/shared/domain/problems";

export type Client = "api" | "pad" | "mcp" | "app" | "raycast";

/** `told`: with the whole message and every detail. Otherwise, why the client can't meet it. */
type Answer = "told" | { never: string };

export type Mistake = {
  what: string;
  /** The text of a note that has it, and its tags when they are what is wrong. */
  body: string;
  tags?: readonly string[];
  /** The search that has it, when it isn't a note. */
  query?: string;
  /** Told when it is tried in the playground, when a note with it is saved, when it is searched, and when a view of it is saved. */
  told: readonly ("tried" | "saved" | "searched" | "viewed")[];
  says: Partial<Problem> & Pick<Problem, "code" | "message">;
  /** Every client, by type: a row that forgets one doesn't compile. */
  clients: Record<Client, Answer>;
};

const inText: Mistake["clients"] = {
  api: "told",
  pad: "told",
  mcp: "told",
  app: "told",
  raycast: "told",
};

/** What the app is given to draw the mistakes of saved notes, and to word refusals. */
export type Shown = {
  notes: Note[];
  rules: RecurringRule[];
  queries: string[];
  refusals: { status: number; body: unknown }[];
};

/** A request the API refuses, and how each client makes it. */
export type Refusal = {
  what: string;
  /** What every client tells, the message whole. */
  says: Omit<ErrorBody, "problems"> & { problems?: readonly Partial<Problem>[] };
  /** What the app says in Portuguese: the message itself for what is written by hand. */
  portuguese: string;
  clients: {
    api: { method: string; path: string; body?: unknown };
    pad: readonly string[] | { never: string };
    /** With what the tool says instead, where every client's message lacks what an agent does next. */
    mcp:
      | readonly [tool: string, args: Record<string, unknown>, instead?: string]
      | { never: string };
    raycast: ((api: Api) => Promise<unknown>) | { never: string };
  };
};

const both = ["tried", "saved"] as const;
const search = ["searched", "viewed"] as const;

const block = (fence: string, ...lines: string[]) => ["```" + fence, ...lines, "```"].join("\n");

export const MISTAKES: readonly Mistake[] = [
  {
    what: "a block with a mistake inside a quote",
    body: block("pad-stat", 'label = "Open"')
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n"),
    told: both,
    says: {
      code: "fieldMissing",
      message: 'Missing required field "query".',
      component: "pad-stat",
      line: 1,
      field: "query",
    },
    clients: inText,
  },
  {
    what: "a component's name misspelled",
    told: both,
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
    told: both,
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
    told: both,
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
    told: both,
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
    told: both,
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
    told: both,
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
    told: both,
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
    told: both,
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
    told: both,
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
    told: ["tried"],
    body: block("pad-history", 'property = "rent"', 'from = "Nobody"'),
    says: { code: "blockFailed", message: 'No note is named "Nobody".', line: 1 },
    clients: {
      ...inText,
      app: { never: "it asks the server for each block, which `api` stands for" },
      raycast: { never: "it shows a note's text as it is written" },
    },
  },
  {
    what: "a schedule's cycle misspelled",
    told: ["saved"],
    body: "Pay",
    tags: ["kind:template", "every:montly", "next:2999-01-01"],
    says: {
      code: "scheduleInvalid",
      message:
        '"every:montly" isn\'t how often a note can be made, so none is. Did you mean "monthly"?',
      field: "every",
      suggestion: "monthly",
    },
    clients: inText,
  },
  {
    what: "a schedule's date that isn't a day",
    told: ["saved"],
    body: "Pay",
    tags: ["kind:template", "every:monthly", "next:2026-02-31"],
    says: {
      code: "scheduleInvalid",
      message: '"next:2026-02-31" isn\'t a date, so no note is made. Write it as next:YYYY-MM-DD.',
      field: "next",
    },
    clients: inText,
  },
  {
    what: "a schedule with no date",
    told: ["saved"],
    body: "Pay",
    tags: ["kind:template", "every:monthly"],
    says: {
      code: "scheduleMissing",
      message:
        'The schedule has no "next:", so no note is made. Add the day of the next one, as next:YYYY-MM-DD.',
      field: "next",
    },
    clients: inText,
  },
  {
    what: "a schedule's end that isn't a date",
    told: ["saved"],
    body: "Pay",
    tags: ["kind:template", "every:monthly", "next:2999-01-01", "until:summer"],
    says: {
      code: "scheduleInvalid",
      message:
        "\"until:summer\" isn't a date, so the schedule doesn't end. Write it as until:YYYY-MM-DD.",
      field: "until",
    },
    clients: inText,
  },
  {
    what: "a schedule's page that isn't there",
    told: ["saved"],
    body: "Pay",
    tags: ["kind:template", "every:monthly", "next:2999-01-01", "into:nowhere"],
    says: {
      code: "scheduleTarget",
      message: '"into:nowhere" names no live page, so no note is made until it does.',
      field: "into",
    },
    clients: inText,
  },
  {
    what: "a block's search with a condition that doesn't read",
    told: both,
    body: block("pad-stat", 'label = "x"', 'query = "#due<notaday"'),
    says: {
      code: "searchCondition",
      message:
        '"#due<notaday" finds nothing: "notaday" isn\'t a date, a number or an amount. Write one such as 2026-12-31, today, 7d, 100 or brl100.',
      field: "query",
      line: 3,
    },
    clients: inText,
  },
  {
    what: "a condition compared with what isn't a value",
    told: search,
    body: "",
    query: "milk #due<notaday",
    says: {
      code: "searchCondition",
      message:
        '"#due<notaday" finds nothing: "notaday" isn\'t a date, a number or an amount. Write one such as 2026-12-31, today, 7d, 100 or brl100.',
      position: 6,
    },
    clients: inText,
  },
  {
    what: "a function a search doesn't have",
    told: search,
    body: "",
    query: "#round(amount)>3",
    says: {
      code: "searchCondition",
      message: '"#round(amount)>3" calls "round", and abs() is the only function a search has.',
      position: 1,
    },
    clients: inText,
  },
  {
    what: "a range of dates misspelled",
    told: search,
    body: "",
    query: "#date:this-moth",
    says: {
      code: "searchCondition",
      message: '"#date:this-moth" isn\'t a range of dates. Did you mean "#date:this-month"?',
      position: 1,
      suggestion: "#date:this-month",
    },
    clients: inText,
  },
  {
    what: "an operator misspelled",
    told: search,
    body: "",
    query: "-autor:bob",
    says: {
      code: "searchOperator",
      message:
        '"-autor:bob" is searched as text: there is no operator "autor:". Did you mean "author:"?',
      position: 1,
      suggestion: "-author:bob",
    },
    clients: inText,
  },
  {
    what: "a tag written as an operator",
    told: search,
    body: "",
    query: "tag:launch",
    says: {
      code: "searchOperator",
      message: '"tag:launch" is searched as text: a tag is written with #. Did you mean "#launch"?',
      position: 1,
      suggestion: "#launch",
    },
    clients: inText,
  },
  {
    what: "a kind that isn't written as a tag",
    told: search,
    body: "",
    query: "kind:template",
    says: {
      code: "searchOperator",
      message: '"kind:template" is ignored: a kind is a tag. Did you mean "#kind:template"?',
      position: 1,
      suggestion: "#kind:template",
    },
    clients: inText,
  },
];

/** Codes no text or search meets, and the test that holds each. */
export const ELSEWHERE: Partial<Record<ProblemCode, string>> = {
  requestUnknown: "test/app/server/request-problems.test.ts",
};

const TOTAL = "Spent = sun(amount)";

export const REFUSALS: readonly Refusal[] = [
  {
    what: "a note that isn't there",
    says: { error: "noteNotFound", message: "Note not found" },
    portuguese: "Nota não encontrada",
    clients: {
      api: { method: "GET", path: "/api/notes/nobody" },
      pad: ["show", "nobody"],
      mcp: [
        "scratchpad_get",
        { id: "nobody" },
        'No note has the id "nobody" (scratchpad_search finds one by its words, and scratchpad_trash lists the deleted ones).',
      ],
      raycast: (api) => api.getNote("nobody"),
    },
  },
  {
    what: "a formula that doesn't read",
    says: {
      error: "invalidFormula",
      message: 'There is no function "sun"',
      rule: "formulaFunction",
      params: ["sun"],
      position: 8,
      formula: TOTAL,
    },
    portuguese: 'There is no function "sun"',
    clients: {
      api: { method: "GET", path: `/api/totals?${new URLSearchParams({ total: TOTAL })}` },
      pad: ["totals", "-T", TOTAL],
      mcp: ["scratchpad_totals", { total: [TOTAL] }],
      raycast: { never: "no command of it works out a formula" },
    },
  },
  {
    what: "several fields wrong at once",
    says: {
      error: "invalidBody",
      message: "title must be a string",
      rule: "title",
      problems: [
        { code: "requestInvalid", field: "title" },
        { code: "requestInvalid", field: "tags" },
      ],
    },
    portuguese: "O corpo da requisição tem o formato errado",
    clients: {
      api: { method: "POST", path: "/api/notes", body: { title: 3, tags: 4 } },
      pad: { never: "its arguments are text, which is what the fields take" },
      mcp: { never: "a tool refuses arguments that don't fit it before the API reads them" },
      raycast: (api) => api.createNote({ title: 3, tags: 4 } as unknown as NoteInput),
    },
  },
  {
    what: "a note's formula that doesn't read, among a total's",
    says: {
      error: "invalidFormula",
      message: 'formula: There is no function "sun"',
      rule: "formulaFunction",
      params: ["sun"],
      within: ["formula"],
      position: 7,
      formula: "cost = sun(amount)",
    },
    portuguese: 'formula: There is no function "sun"',
    clients: {
      api: {
        method: "GET",
        path: `/api/totals?${new URLSearchParams({ total: "Spent = sum(cost)", formula: "cost = sun(amount)" })}`,
      },
      pad: ["totals", "-T", "Spent = sum(cost)", "--formula", "cost = sun(amount)"],
      mcp: ["scratchpad_totals", { total: ["Spent = sum(cost)"], formula: ["cost = sun(amount)"] }],
      raycast: { never: "no command of it works out a formula" },
    },
  },
];
