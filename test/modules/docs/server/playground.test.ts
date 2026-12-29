import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { COMPONENT_DOCS, SAMPLES_DAY } from "@/modules/blocks/domain/components";
import { PLAYGROUND_LIMITS, type PlaygroundResult } from "@/modules/docs/domain/playground";

let server: TestServer;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.stop());

const post = async (path: string, body: unknown) => {
  const res = await fetch(new URL(path, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
};
const run = async (input: object, tz = "UTC") => {
  const { status, data } = await post(`/api/playground?tz=${tz}`, input);
  expect([status, data]).toEqual([200, data]);
  return data as PlaygroundResult;
};
const block = (name: string, ...lines: string[]) => ["```" + name, ...lines, "```"].join("\n");

describe("the playground", () => {
  test("shows what the text's blocks show over the sample notes, and what a search finds", async () => {
    const { found, note, problems } = await run({
      query: "#spent #amount>100",
      body: block("pad-stat", 'label = "Entries"', 'query = "#spent"'),
      notes: [
        { title: "Rent", tags: ["spent", "amount:900"] },
        { title: "Tea", tags: ["spent", "amount:3"] },
        { title: "Idea", body: "Not an expense" },
      ],
    });
    expect(found).toEqual([{ title: "Rent", tags: ["spent", "amount:900"] }]);
    expect(note!.stats).toEqual([{ ref: 0, label: "Entries", count: 2 }]);
    expect(problems).toEqual([]);
  });

  test("runs every documented example without a problem", async () => {
    for (const { name, examples } of COMPONENT_DOCS)
      for (const { title, block: body, sample_data: notes = [] } of examples) {
        const { problems } = await run({ body, notes, today: SAMPLES_DAY });
        expect([name, title, problems]).toEqual([name, title, []]);
      }
  });

  test("a title that comes again is the same note, changed later", async () => {
    const { note, found } = await run({
      query: "Flat",
      body: block("pad-history", 'property = "rent"', 'from = "Flat"'),
      notes: [
        { title: "Flat", tags: ["rent:1800"] },
        { title: "Flat", tags: ["rent:2000"] },
      ],
    });
    expect(found).toHaveLength(1);
    expect(note!.histories![0]!.rows!.map((r) => r.value)).toEqual(["2000", "1800"]);
  });

  test("a sample note goes under one before it, so a search inside a page works", async () => {
    const { found } = await run({
      query: "in:Trip",
      notes: [{ title: "Trip" }, { title: "Hotel", parent: "Trip" }, { title: "Tea" }],
    });
    expect(found!.map((n) => n.title)).toEqual(["Hotel"]);
  });

  test("runs as if it were the day it is given, in the zone it is given", async () => {
    const notes = [{ title: "Bill", tags: ["due:2030-02-14"] }];
    for (const tz of ["UTC", "Pacific/Kiritimati", "Etc/GMT%2B12", "America/Sao_Paulo"])
      for (const [today, count] of [
        ["2030-02-14", 0],
        ["2030-02-15", 1],
      ] as const) {
        const { found } = await run({ query: "#due<today", notes, today }, tz);
        expect([tz, today, found!.length]).toEqual([tz, today, count]);
      }
  });

  test("says which block fails, where and why, and still shows the others", async () => {
    const { note, problems } = await run({
      body: [
        block("pad-stat", 'label = "No search"'), // 1
        block("pad-total", 'query = "#a"', 'total = "X = nope(amount)"'), // 4
        block("pad-view", 'view = "Inbox"'), // 8
        block("pad-history", 'property = "rent"', 'from = "Flat"'), // 11
        block("pad-chart", 'property = "rent"', 'from = "Flat"'), // 15
        block("pad-view", 'query = "#a"', 'formulas = ["x = 1 +"]'), // 19
        block("pad-stat", 'label = "Fine"', 'query = "#a"'), // 23
      ].join("\n"),
      notes: [{ title: "A", tags: ["a"] }],
    });
    expect(problems.map((p) => [p.line, p.component])).toEqual([
      [1, "pad-stat"],
      [6, "pad-total"],
      [8, "pad-view"],
      [11, "pad-history"],
      [15, "pad-chart"],
      [21, "pad-view"],
    ]);
    expect(problems[0]!.message).toBe('Missing required field "query".');
    expect(problems[1]!.message).toContain("nope");
    expect(problems[2]!.message).toContain('"Inbox"');
    expect(problems[3]!.message).toContain('"Flat"');
    expect(note!.stats).toMatchObject([{ label: "Fine", count: 1 }]);
  });

  test("neither reads nor changes the account's notes", async () => {
    await post("/api/notes", { title: "Private salary", tags: ["amount:9000"] });
    const all = async () => (await fetch(new URL("/api/notes?records=true", server.url))).json();
    const before = await all();
    const result = await run({
      query: "#amount:9000",
      body: `[[Private salary]]\n${block("pad-stat", 'label = "Mine"', 'query = "#amount:9000"')}`,
      notes: [{ title: "Sample" }],
    });
    expect(result.found).toEqual([]);
    expect(result.note!.stats[0]!.count).toBe(0);
    expect(result.note!.links).toEqual([]);
    expect(await all()).toEqual(before);
  });

  test("writes nothing to the server's database: no user, note or share", async () => {
    const stored = () =>
      server.run(
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          return yield* sql`SELECT (SELECT COUNT(*) FROM users) AS users,
                                   (SELECT COUNT(*) FROM notes) AS notes,
                                   (SELECT COUNT(*) FROM shares) AS shares,
                                   (SELECT COUNT(*) FROM activity) AS activity`;
        }),
      );
    const before = await stored();
    await run({ query: "#a", body: "Hello", notes: [{ title: "A", tags: ["a"] }] });
    await fetch(new URL("/api/components/pad-view/previews", server.url));
    expect(await stored()).toEqual(before);
  });

  test("two runs at once don't see each other's notes", async () => {
    const runs = await Promise.all(
      ["a", "b", "c", "d"].map((title) => run({ query: "", notes: [{ title }] })),
    );
    expect(runs.map((r) => r.found!.map((n) => n.title))).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });

  test("counts each component that a run works out, wherever it is written", async () => {
    const stat = (prefix: string, inner: string) =>
      `${prefix}\`\`\`pad-stat\n${inner}label = "A"\n${inner}query = "#a"\n${inner}\`\`\``;
    const places = [
      stat("", ""),
      stat("- ", "  "),
      stat("> ", "> "),
      `[^1]: x\n\n${stat("    ", "    ")}`,
    ];
    for (const place of places) {
      const of = (count: number) => `a[^1]\n\n${Array(count).fill(place).join("\n\n")}`;
      const over = await post("/api/playground", { body: of(PLAYGROUND_LIMITS.components + 1) });
      expect([place, over.status]).toEqual([place, 400]);
      const within = await post("/api/playground", { body: of(PLAYGROUND_LIMITS.components) });
      expect([place, within.status]).toEqual([place, 200]);
    }
  });

  test("refuses what isn't a run, and what is over a limit, saying which", async () => {
    const { notes, components, characters } = PLAYGROUND_LIMITS;
    const stat = block("pad-stat", 'label = "A"', 'query = "#a"');
    const refused: [unknown, string][] = [
      [{}, "playgroundShape"],
      [[], "playgroundShape"],
      [{ body: 3 }, "playgroundShape"],
      [{ query: "a", today: "2026-02-30" }, "playgroundToday"],
      [{ query: "a", today: "soon" }, "playgroundToday"],
      [{ query: "a", notes: [{ title: " " }] }, "playgroundShape"],
      [{ query: "a", notes: [{ title: "A", parent: "B" }, { title: "B" }] }, "playgroundParent"],
      [{ query: "a", notes: [{ title: "A" }, { title: "A", parent: "A" }] }, "playgroundParent"],
      [
        { query: "a", notes: Array.from({ length: notes + 1 }, (_, i) => ({ title: `${i}` })) },
        "playgroundLimit",
      ],
      [
        {
          body: Array(components + 1)
            .fill(stat)
            .join("\n"),
        },
        "playgroundLimit",
      ],
      [{ body: "x".repeat(characters) }, "playgroundLimit"],
    ];
    for (const [input, rule] of refused)
      expect(await post("/api/playground", input)).toMatchObject({
        status: 400,
        data: { error: "invalidBody", rule },
      });
    expect((await post("/api/playground?tz=Nowhere", { query: "a" })).status).toBe(400);
    await run({ body: Array(components).fill(stat).join("\n") });
  });
});
