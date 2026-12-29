import { afterAll, beforeAll, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

import type { RuleName } from "@/shared/domain/rules";

const TOKEN = "s3cret";
let server: TestServer;
let id: string;

const ask = async (method: string, path: string, body?: unknown, type = "application/json") => {
  const res = await fetch(new URL(path.replace(":id", id), server.url), {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": type },
    ...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
  return res.json();
};

beforeAll(async () => {
  server = await testServer({ token: TOKEN });
  ({ id } = await ask("POST", "/api/notes", { title: "One", body: "same same" }));
  for (const _ of [1, 2])
    await ask("POST", "/api/notes", { title: "Twin", body: "x", tags: ["kind:template"] });
});
afterAll(() => server.stop());

const TOKEN_INPUT = { name: "n", scopes: ["notes:read:self"] };

/** A request, the rule it breaks, and the English every client that reads `message` relies on. */
const REFUSED: [
  rule: RuleName,
  message: string,
  method: string,
  path: string,
  body?: unknown,
  type?: string,
][] = [
  ["title", "title must be a string", "POST", "/api/notes", { title: 1 }],
  ["notAnObject", "Expected a JSON object", "POST", "/api/notes", []],
  [
    "templateOnEdit",
    "template and now apply only when creating a note",
    "PATCH",
    "/api/notes/:id",
    { now: "x" },
  ],
  [
    "templateNow",
    "now must be an ISO date and time",
    "POST",
    "/api/notes",
    { template: "Twin", now: "x" },
  ],
  [
    "contentType",
    'Unsupported Content-Type "text/xml"; send application/json or text/plain',
    "POST",
    "/api/notes",
    "<a/>",
    "text/xml",
  ],
  ["notText", "text must be a string", "POST", "/api/notes/:id/append", { text: 1 }],
  ["noEdits", "edits must be a non-empty array", "POST", "/api/notes/:id/replace", {}],
  ["notObject", "edits[0] must be an object", "POST", "/api/notes/:id/replace", { edits: [1] }],
  [
    "emptyText",
    "edits[0].old must be a non-empty string",
    "POST",
    "/api/notes/:id/replace",
    { edits: [{ old: "", new: "" }] },
  ],
  [
    "sectionMissing",
    "No section of the note has this name; GET /api/notes/{id}/outline lists their names",
    "GET",
    "/api/notes/:id/part?section=absent",
  ],
  ["linesPastEnd", "The note ends at line 1", "GET", "/api/notes/:id/part?lines=2-"],
  [
    "charPastEnd",
    "from_char is past the end: there are 9 characters",
    "GET",
    "/api/notes/:id/part?from_char=10",
  ],
  [
    "editMissing",
    "edits[0]: its old text isn't in the note",
    "POST",
    "/api/notes/:id/replace",
    { edits: [{ old: "absent", new: "" }] },
  ],
  [
    "editRepeated",
    "edits[0]: its old text is in the note 2 times",
    "POST",
    "/api/notes/:id/replace",
    { edits: [{ old: "same", new: "" }] },
  ],
  ["notBoolean", "links must be a boolean", "POST", "/api/notes/:id/share", { links: 1 }],
  [
    "shareAddress",
    "address must be private or standard",
    "POST",
    "/api/notes/:id/share",
    { address: null },
  ],
  ["objectOrNothing", "send an object, or nothing", "POST", "/api/notes/:id/share", []],
  ["entryIds", "ids must be a non-empty array of entry ids", "POST", "/api/activity/revert", {}],
  ["notDateTime", "since must be an ISO date-time", "GET", "/api/activity?since=x"],
  ["notTrueOrFalse", "reviewed must be true or false", "GET", "/api/activity?reviewed=x"],
  ["timeZone", "tz must be an IANA time zone name", "GET", "/api/notes?tz=Nowhere"],
  ["nameRequired", "name is required", "GET", "/api/notes/named"],
  [
    "fromOrSince",
    "Pass either from or since, not both",
    "GET",
    "/api/notes/:id/diff?from=1&since=2026-01-01",
  ],
  ["emptyText", "name must be a non-empty string", "POST", "/api/views", { query: "x" }],
  [
    "options",
    "options must be an object",
    "POST",
    "/api/views",
    { name: "v", query: "x", options: 1 },
  ],
  [
    "tokenExpiry",
    "expires_in must be 1h, 1d, 30d, or never",
    "POST",
    "/api/tokens",
    { ...TOKEN_INPUT, expires_in: "2y" },
  ],
  ["roleUnknown", "Unknown role_id", "POST", "/api/invites", { role_id: "nobody" }],
  [
    "redirectFragment",
    "https://a.example/#x has a fragment",
    "POST",
    "/api/oauth/redirects",
    { redirect_uri: "https://a.example/#x" },
  ],
];

for (const [rule, message, method, path, body, type] of REFUSED)
  test(`"${message}" comes with its rule, so a client can say it in another language`, async () => {
    const answer = await ask(method, path, body, type);
    expect(answer).toMatchObject({ rule, message });
  });

test("a title two templates have names both, as params", async () => {
  const answer = await ask("POST", "/api/notes", { template: "Twin" });
  expect(answer).toMatchObject({ error: "ambiguousTemplate", rule: "templateAmbiguous" });
  expect(answer.params).toHaveLength(3);
  expect(answer.message).toBe(
    `More than one template is titled "Twin": use the id of the one you mean (${answer.params.slice(1).join(", ")})`,
  );
});

/** A read whose formulas can't be worked out, what it breaks, and the names that lead there. */
const FORMULAS: [query: string, rule: RuleName, within: string[] | undefined, message: string][] = [
  [
    "/api/totals?total=1 %2B",
    "formulaNoValueAtEnd",
    undefined,
    "Expected a value but found the end",
  ],
  [
    "/api/totals?total=Most = max(fees)&formula=fees = -title&input=title=hi",
    "formulaNegate",
    ["Most", "fees"],
    "Most: fees: Can't negate text",
  ],
  [
    "/api/notes?formula=a = a",
    "formulaLoop",
    ["formula"],
    "formula: Formulas read each other in a loop: a → a",
  ],
  [
    "/api/notes?formula=b = running_sum(n)",
    "formulaNeedsSort",
    ["b"],
    "b: running_sum needs a sort. Sort this view by a property, such as date.",
  ],
  [
    "/api/notes?formula=b = running_sum(n)&sort=b",
    "formulaSortRunning",
    ["b"],
    "b: a view can't be sorted by a running sum, which depends on the order",
  ],
  [
    '/api/totals?total=T = history("this", "n", count())',
    "formulaHistoryThis",
    ["T"],
    'T: history("this") needs the note the formula is in: name it by id or title',
  ],
  [
    '/api/totals?total=T = history("Twin", "n", count())',
    "noteAmbiguous",
    ["T"],
    "T: Several notes are titled “Twin”: use its id",
  ],
];

test.each(FORMULAS)("%s names its rule and the way to it", async (path, rule, within, message) => {
  const said = await ask("GET", path);
  expect(said).toMatchObject({ error: "invalidFormula", rule, message });
  expect(said.within).toEqual(within);
});

test("names the view options that don't read, and keeps the schema's account of them", async () => {
  const options = { sort: "title", rowsBy: "author", totals: ["count()"] };
  const said = await ask("POST", "/api/views", { name: "Wrong", query: "x", options });
  expect(said).toMatchObject({
    error: "invalidViewOptions",
    rule: "viewOptions",
    params: ["sort", "rowsBy"],
  });
  expect(said.message).toStartWith("options: ");
});
