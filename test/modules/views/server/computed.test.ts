import { afterEach, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

let server: TestServer | undefined;
afterEach(async () => {
  await server?.stop();
  server = undefined;
});

async function call(method: string, path: string, body?: unknown) {
  server ??= await testServer({});
  const res = await fetch(new URL(path, server.url), {
    method,
    ...(body !== undefined && {
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

const bill = (amount: string, tags: string[] = []) =>
  call("POST", "/api/notes", { body: "bill", tags: ["bill", `amount:${amount}`, ...tags] });

const params = (values: Record<string, string | string[]>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    for (const v of [value].flat()) search.append(key, v);
  return search.toString();
};

const BRL =
  'amount_brl = if(currency(amount) == "usd", money("brl", number(amount) * usd_brl), amount)';

describe("inputs and formulas on /api/totals", () => {
  test("a total aggregates a per-note formula that reads an input", async () => {
    await bill("brl10");
    await bill("usd10");
    const { status, data } = await call(
      "GET",
      `/api/totals?${params({ q: "#bill", formula: BRL, input: "usd_brl=5.40", total: "All = sum(amount_brl)" })}`,
    );
    expect(status).toBe(200);
    expect(data.totals[0].value).toEqual({
      type: "money",
      amounts: [{ currency: "brl", amount: "64.00" }],
    });
  });

  test("a total reads an input outside any note, and today() the request's zone", async () => {
    const { data } = await call(
      "GET",
      `/api/totals?${params({ q: "#none", input: "rate=2", total: ["Twice = rate * 2", "Day = today()"], tz: "UTC" })}`,
    );
    expect(data.totals[0].value).toEqual({ type: "number", number: 4 });
    expect(data.totals[1].value.type).toBe("date");
  });

  test("a loop of formulas is a 400 invalidFormula naming it", async () => {
    const { status, data } = await call(
      "GET",
      `/api/totals?${params({ formula: ["a = b + 1", "b = a + 1"], total: "x = 1" })}`,
    );
    expect(status).toBe(400);
    expect(data.error).toBe("invalidFormula");
    expect(data.message).toContain("a → b → a");
  });

  test("an input without a value is a 400 invalidParam", async () => {
    const { status, data } = await call(
      "GET",
      `/api/totals?${params({ input: "rate", total: "x = 1" })}`,
    );
    expect(status).toBe(400);
    expect(data.error).toBe("invalidParam");
  });
});

describe("formulas on the list", () => {
  test("each note answers with its computed values beside it", async () => {
    await bill("brl10");
    await bill("usd10");
    const { data } = await call(
      "GET",
      `/api/notes?${params({ q: "#bill", formula: BRL, input: "usd_brl=5" })}`,
    );
    const values = data.map((n: any) => n.computed.amount_brl.amounts[0].amount).toSorted();
    expect(values).toEqual(["10.00", "50.00"]);
  });

  test("a list without formulas has no computed values", async () => {
    await bill("brl10");
    const { data } = await call("GET", "/api/notes");
    expect(data[0].computed).toBeUndefined();
  });

  test("sorting by a formula orders every match before the page is cut", async () => {
    for (const day of ["2026-12-20", "2026-12-18", "2026-12-25", "2026-12-19"])
      await call("POST", "/api/notes", { body: "t", tags: ["task", `due:${day}`] });
    await call("POST", "/api/notes", { body: "no due", tags: ["task"] });
    const query = (extra: Record<string, string>) =>
      params({ q: "#task", formula: "left = days(today(), due)", ...extra });
    const first = await call("GET", `/api/notes?${query({ sort: "left", limit: "2" })}`);
    expect(first.data.map((n: any) => n.tags.find((t: string) => t.startsWith("due:")))).toEqual([
      "due:2026-12-18",
      "due:2026-12-19",
    ]);
    const second = await call(
      "GET",
      `/api/notes?${query({ sort: "left", limit: "2", offset: "2" })}`,
    );
    expect(second.data.map((n: any) => n.tags.find((t: string) => t.startsWith("due:")))).toEqual([
      "due:2026-12-20",
      "due:2026-12-25",
    ]);
    const desc = await call("GET", `/api/notes?${query({ sort: "-left", limit: "1" })}`);
    expect(desc.data[0].tags).toContain("due:2026-12-25");
    // A note with no due date has none to sort by: last in both directions.
    const all = await call("GET", `/api/notes?${query({ sort: "-left" })}`);
    expect(all.data.at(-1).tags).not.toContain("due:2026-12-25");
    expect(all.data.at(-1).computed.left.type).toBe("none");
  });

  test("a formula that can't be read is a 400 with its position", async () => {
    const { status, data } = await call("GET", `/api/notes?${params({ formula: "x = 1 +" })}`);
    expect(status).toBe(400);
    expect(data.error).toBe("invalidFormula");
    expect(typeof data.position).toBe("number");
  });
});

describe("where a formula fails to be worked out", () => {
  const mixed = "fees = price + fee";
  const twice = "twice = fees * 2";
  const seed = () =>
    call("POST", "/api/notes", { body: "x", tags: ["mix", "price:usd1", "fee:brl1"] });
  const refused = async (path: string, values: Record<string, string | string[]>) => {
    const { status, data } = await call("GET", `${path}?${params({ q: "#mix", ...values })}`);
    expect(status).toBe(400);
    return data as { message: string; position: number };
  };

  test("a list names the formula and points into its line", async () => {
    await seed();
    const { message, position } = await refused("/api/notes", { formula: mixed });
    expect(message).toStartWith("fees: ");
    expect(position).toBe(mixed.indexOf("price"));
  });

  test("a total points at where its own line reads the formula", async () => {
    await seed();
    const total = "Most = max(fees)";
    const { message, position } = await refused("/api/totals", { formula: mixed, total });
    expect(message).toStartWith("Most: fees: ");
    expect(position).toBe(total.indexOf("fees"));
  });

  test("a formula read through another is named all the way down", async () => {
    await seed();
    const total = "Most = max(twice)";
    const inTotal = await refused("/api/totals", { formula: [mixed, twice], total });
    expect(inTotal.message).toStartWith("Most: twice: fees: ");
    expect(inTotal.position).toBe(total.indexOf("twice"));
    const inList = await refused("/api/notes", { formula: [twice, mixed] });
    expect(inList.message).toStartWith("twice: fees: ");
    expect(inList.position).toBe(twice.indexOf("fees"));
  });
});
