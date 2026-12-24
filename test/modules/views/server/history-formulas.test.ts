import { afterEach, describe, expect, test } from "bun:test";

import { apiOn, type TestServer, testServer } from "@test/support";

import { LINK_HEADER } from "@/shared/domain/pages";

let server: TestServer | undefined;
afterEach(async () => {
  await server?.stop();
  server = undefined;
});

const start = async () => {
  server = await testServer({});
  return { url: server.url, api: apiOn(server.url) };
};
type Api = Awaited<ReturnType<typeof start>>["api"];

const get = async (url: URL, path: string, params: Record<string, string | string[]>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    for (const v of [value].flat()) search.append(key, v);
  const res = await fetch(new URL(`${path}?${search}`, url));
  return { status: res.status, data: await res.json() };
};

// Saves by one author within minutes are one revision, so each change has its own author.
async function bill(api: Api, title: string, amounts: string[], tags: string[] = ["bill"]) {
  const [first, ...rest] = amounts;
  const note = await api("POST", "/api/notes", { title, tags: [...tags, `amount:${first}`] }, "a0");
  for (const [i, amount] of rest.entries())
    await api(
      "PATCH",
      `/api/notes/${note.id}`,
      { tags: [...tags, `amount:${amount}`] },
      `a${i + 1}`,
    );
  return note.id as string;
}

const money = (amount: string) => ({ type: "money", amounts: [{ currency: "brl", amount }] });
const number = (n: number) => ({ type: "number", number: n });
const values = (data: any) => data.totals.map((t: any) => t.value);

async function bills() {
  const { url, api } = await start();
  const rent = await bill(api, "Rent", ["brl2000", "brl2100", "brl2250.50"]);
  const gym = await bill(api, "Gym", ["brl100"]);
  return { url, api, rent, gym };
}

describe("history in GET /api/totals", () => {
  test("per-note functions inside aggregates, and history() of one note", async () => {
    const { url } = await bills();
    const { status, data } = await get(url, "/api/totals", {
      q: "#bill",
      total: [
        "Rise = sum(amount - history_first(amount))",
        "Changes = sum(history_count(amount))",
        "Before = sum(history_prev(amount))",
        'Peak = history("rent", "amount", max(value))',
        'Times = history("Rent", "amount", count())',
        'Ago = sum(history_at(amount, "-1d"))',
        "Now = sum(history_at(amount, today()))",
      ],
    });
    expect(status).toBe(200);
    expect(values(data)).toEqual([
      money("250.50"),
      number(4),
      money("2100.00"),
      money("2250.50"),
      number(3),
      { type: "number", number: 0 },
      money("2350.50"),
    ]);
  });

  test("inside total() and for each group", async () => {
    const { url } = await bills();
    const { data } = await get(url, "/api/totals", {
      q: "#bill",
      total: 'All = total("#bill", sum(history_first(amount)))',
      group: "bill:",
    });
    expect(values(data)).toEqual([money("2100.00")]);
  });

  test("this is the note the request names", async () => {
    const { url, rent } = await bills();
    const total = 'history("this", "amount", count())';
    expect(values((await get(url, "/api/totals", { total, this: rent })).data)).toEqual([
      number(3),
    ]);
    const none = await get(url, "/api/totals", { total });
    expect(none.status).toBe(400);
    expect(none.data).toMatchObject({ error: "invalidFormula", position: 8 });
    expect((await get(url, "/api/totals", { total, this: "missing1" })).status).toBe(400);
  });

  test.each([
    ['X = history("Nobody", "amount", count())', /No note is titled/, 12],
    ['X = sum(history("Rent", "amount", count()))', /inside an aggregate/, 8],
    ["X = history_first(amount)", /note by note/, 4],
  ])("%s is invalidFormula", async (total, message, position) => {
    const { url } = await bills();
    const { status, data } = await get(url, "/api/totals", { total });
    expect(status).toBe(400);
    expect(data).toMatchObject({ error: "invalidFormula", position });
    expect(data.message).toMatch(message);
  });

  test("a title two notes share asks for an id", async () => {
    const { url, api } = await bills();
    await api("POST", "/api/notes", { title: "Rent" });
    const { data } = await get(url, "/api/totals", {
      total: 'history("Rent", "amount", count())',
    });
    expect(data.message).toMatch(/Several notes are titled/);
  });
});

describe("history in GET /api/notes", () => {
  test("computed for each note, sorted over every match, and running over it", async () => {
    const { url, rent, gym } = await bills();
    const sorted = await get(url, "/api/notes", {
      q: "#bill",
      formula: [
        "rise = amount - history_first(amount)",
        'peak = history("this", "amount", max(value))',
      ],
      this: gym,
      sort: "-rise",
      limit: "1",
    });
    expect(sorted.data.map((n: any) => [n.id, n.computed.rise, n.computed.peak])).toEqual([
      [rent, money("250.50"), money("100.00")],
    ]);
    const running = await get(url, "/api/notes", {
      q: "#bill",
      formula: "seen = running_sum(history_count(amount))",
      sort: "title",
    });
    expect(running.data.map((n: any) => [n.title, n.computed.seen])).toEqual([
      ["Gym", number(1)],
      ["Rent", number(4)],
    ]);
  });
});

describe("history on a shared page", () => {
  const card = (total: string) => `\`\`\`pad-total\nquery = "#bill"\ntotal = '${total}'\n\`\`\``;

  test("reads shared notes only, and names no note it can't read", async () => {
    const { url, api } = await start();
    const rent = await bill(api, "Rent", ["brl2000", "brl2100"]);
    await bill(api, "Secret", ["brl1", "brl98765"]);
    const host = await api("POST", "/api/notes", {
      title: "Dashboard",
      body: [
        card('history("Rent", "amount", max(value))'),
        card('history("Secret", "amount", count())'),
        card('history("this", "kwh", sum(value))'),
        card("sum(history_first(amount))"),
        '```pad-view\nquery = "#bill"\nformulas = ["first = history_first(amount)", \'s = history("Secret", "amount", count())\']\nproperties = ["first", "s"]\n```',
      ].join("\n\n"),
      tags: ["kwh:5"],
    });
    await api("POST", `/api/notes/${rent}/share`, {});
    const { share } = await api("POST", `/api/notes/${host.id}/share`, { embeds: false });
    const res = await fetch(new URL("/api/shared/note", url), {
      headers: { [LINK_HEADER]: share.token },
    });
    const page = await res.json();
    expect(page.totals.map((t: any) => t.answer.totals[0].value)).toEqual([
      money("2100.00"),
      { type: "none" },
      number(5),
      money("2000.00"),
    ]);
    expect(page.embeds[0].notes.map((n: any) => n.computed)).toEqual([
      { first: money("2000.00"), s: { type: "none" } },
    ]);
    const sent = JSON.stringify(page);
    for (const secret of ["Secret", "history", "98765", '"author"'])
      expect(sent).not.toContain(secret);
  });
});

test.each([
  ["/api/totals", { total: 'Ago = sum(history_at(amount, "-1d"))' }],
  ["/api/notes", { formula: 'ago = history_at(amount, "-1d")' }],
])("%s of a formula that reads the day holds it in its version", async (path, params) => {
  const { url } = await bills();
  const res = await fetch(
    new URL(`${path}?${new URLSearchParams({ q: "#bill", ...params })}`, url),
  );
  expect(res.headers.get("etag")).toMatch(/-\d{4}-\d{2}-\d{2}"$/);
});
