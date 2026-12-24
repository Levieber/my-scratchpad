import { afterEach, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

import { LINK_HEADER } from "@/shared/domain/pages";

let server: TestServer | undefined;
afterEach(async () => {
  await server?.stop();
  server = undefined;
});

async function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  server ??= await testServer({});
  const res = await fetch(new URL(path, server.url), {
    method,
    headers: {
      ...(body !== undefined && { "content-type": "application/json" }),
      ...headers,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

const query = (values: Record<string, string | string[]>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    for (const v of [value].flat()) search.append(key, v);
  return search.toString();
};

const entry = (title: string, amount: string, date?: string, extra: string[] = []) =>
  call("POST", "/api/notes", {
    title,
    body: title,
    tags: ["ledger", `amount:${amount}`, ...(date ? [`date:${date}`] : []), ...extra],
  });

/** Made out of order, two on one day, one with no date. */
async function ledger() {
  await entry("rent", "brl-20", "2026-10-02");
  await entry("salary", "brl100", "2026-09-01");
  await entry("first", "brl5", "2026-10-02");
  await entry("loose", "brl1000");
  await entry("last", "brl-1", "2026-11-03");
}

const BALANCE = "balance = running_sum(amount)";

const list = async (values: Record<string, string | string[]>) => {
  const { status, data } = await call(
    "GET",
    `/api/notes?${query({ q: "#ledger", formula: BALANCE, ...values })}`,
  );
  if (status !== 200) return { status, data };
  return {
    status,
    data: data.map((n: { title: string; computed: { balance: any } }) => [
      n.title,
      n.computed.balance.amounts?.[0]?.amount ?? null,
    ]),
  };
};

const ASCENDING = [
  ["salary", "100.00"],
  ["rent", "80.00"],
  ["first", "85.00"],
  ["last", "84.00"],
  ["loose", null],
];

describe("running_sum on /api/notes", () => {
  test("adds oldest first, ties in the order made, with no figure for a note without a date", async () => {
    await ledger();
    expect((await list({ sort: "date" })).data).toEqual(ASCENDING);
  });

  test("newest first is the same balances backwards, on every page", async () => {
    await ledger();
    const newest = [...ASCENDING.slice(0, 4).toReversed(), ASCENDING[4]];
    expect((await list({ sort: "-date" })).data).toEqual(newest);
    expect((await list({ sort: "-date", limit: "2", offset: "2" })).data).toEqual(
      newest.slice(2, 4),
    );
  });

  test("sorts by another formula, and refuses its own figure or no sort", async () => {
    await ledger();
    const formula = [BALANCE, "size = abs(amount)"];
    const bySize = await list({ formula, sort: "size" });
    expect(bySize.data.map((row: unknown[]) => row[0])).toEqual([
      "last",
      "first",
      "rent",
      "salary",
      "loose",
    ]);
    for (const sort of [{}, { sort: "balance" }] as Record<string, string>[]) {
      const { status, data } = await list(sort);
      expect([status, data.error]).toEqual([400, "invalidFormula"]);
      expect(data.message).toStartWith("balance: ");
    }
  });

  test("a magnitude sort leaves a note without a number out of the sum", async () => {
    await ledger();
    await entry("words", "brl50", "2026-09-03", ["size:unknown"]);
    await entry("sized", "brl7", "2026-09-04", ["size:2"]);
    const { data } = await list({ sort: "-abs(size)" });
    expect(data[0]).toEqual(["sized", "7.00"]);
    expect(data.filter((row: unknown[]) => row[1] !== null)).toHaveLength(1);
  });

  test("entries a list leaves out still add up", async () => {
    const page = await call("POST", "/api/notes", {
      title: "Records",
      body: "Records",
      tags: ["kind:records"],
    });
    await call("POST", "/api/notes", {
      title: "hidden",
      body: "hidden",
      tags: ["date:2026-01-01", "amount:brl100"],
      parent_id: page.data.id,
    });
    await call("POST", "/api/notes", {
      title: "shown",
      body: "shown",
      tags: ["date:2026-01-02", "amount:brl1"],
    });
    const { data } = await call("GET", `/api/notes?${query({ formula: BALANCE, sort: "date" })}`);
    expect(data.map((n: any) => n.title)).toEqual(["shown", "Records"]);
    expect(data[0].computed.balance.amounts[0].amount).toBe("101.00");
  });

  test("a total may read the running formula, given the sort", async () => {
    await ledger();
    const { data } = await call(
      "GET",
      `/api/totals?${query({ q: "#ledger", formula: BALANCE, sort: "-date", total: "Low = min(balance)" })}`,
    );
    expect(data.totals[0].value.amounts[0].amount).toBe("80.00");
  });
});

describe("running_sum on /api/totals", () => {
  test("month groups hold everything up to their month, newest first as ever", async () => {
    await ledger();
    const { data } = await call(
      "GET",
      `/api/totals?${query({ q: "#ledger", group: "month:date", total: "Balance = running_sum(amount, brl 10)" })}`,
    );
    const amount = (value: { amounts?: { amount: string }[] }) => value.amounts?.[0]?.amount;
    expect(data.groups.map((g: any) => [g.key, amount(g.totals[0].value)])).toEqual([
      ["2026-11", "94.00"],
      ["2026-10", "95.00"],
      ["2026-09", "110.00"],
      [null, undefined],
    ]);
    expect(amount(data.totals[0].value)).toBe("94.00");
  });

  test("a grouping by prefix is refused", async () => {
    await ledger();
    const { status, data } = await call(
      "GET",
      `/api/totals?${query({ q: "#ledger", group: "category:", total: "running_sum(amount)" })}`,
    );
    expect([status, data.error]).toEqual([400, "invalidFormula"]);
  });
});

describe("running_sum on a shared page", () => {
  test("accumulates over shared notes alone", async () => {
    const share = async (id: string) =>
      (await call("POST", `/api/notes/${id}/share`, {})).data.share.token as string;
    await share((await entry("salary", "brl100", "2026-09-01")).data.id);
    await entry("secret", "brl5000", "2026-09-02");
    await share((await entry("rent", "brl-20", "2026-10-02")).data.id);
    const page = await call("POST", "/api/notes", {
      title: "Account",
      body: [
        "```pad-view v2",
        'query = "#ledger"',
        'layout = "table"',
        'sort = "date desc"',
        'formulas = ["balance = running_sum(amount)"]',
        'properties = ["balance"]',
        'totals = ["Lowest = min(balance)"]',
        "```",
        "```pad-total",
        'query = "#ledger"',
        'total = "Balance = running_sum(amount)"',
        "```",
      ].join("\n"),
    });
    const token = await share(page.data.id);
    const { data } = await call("GET", "/api/shared/note", undefined, { [LINK_HEADER]: token });
    const amounts = (v: any) => v.amounts[0].amount;
    expect(data.embeds[0].notes.map((n: any) => [n.title, amounts(n.computed.balance)])).toEqual([
      ["rent", "80.00"],
      ["salary", "100.00"],
    ]);
    expect(amounts(data.embeds[0].totals.totals[0].value)).toBe("80.00");
    expect(JSON.stringify(data)).not.toContain("5000");
    expect(JSON.stringify(data.totals)).toContain('"80.00"');
  });
});
