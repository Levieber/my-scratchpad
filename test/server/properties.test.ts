// Search comparisons and sorting by property through the API.
import { afterEach, describe, expect, setSystemTime, test } from "bun:test";

import { apiOn, type TestServer, testServer } from "@test/support";

import type { Note } from "@/shared/domain";

let server: TestServer | undefined;

afterEach(async () => {
  setSystemTime();
  await server?.stop();
  server = undefined;
});

const get = async (path: string, headers: Record<string, string> = {}) => {
  const res = await fetch(new URL(path, server!.url), { headers });
  return {
    status: res.status,
    headers: res.headers,
    data: res.status === 304 ? null : await res.json(),
  };
};

async function seed(notes: Record<string, string[]>) {
  server = await testServer();
  const call = apiOn(server.url);
  for (const [title, tags] of Object.entries(notes))
    await call("POST", "/api/notes", { title, body: title, tags });
}

const titles = async (params: Record<string, string>) => {
  const { status, data } = await get(`/api/notes?${new URLSearchParams(params)}`);
  expect(status).toBe(200);
  return (data as Note[]).map((n) => n.title);
};
const found = async (q: string, more: Record<string, string> = {}) =>
  (await titles({ q, ...more })).toSorted();

describe("comparisons", () => {
  test("match, exclude and combine with other tags", async () => {
    await seed({
      rent: ["amount:brl-1500", "due:2026-12-01"],
      salary: ["amount:brl5000"],
      domain: ["amount:usd-12", "due:2026-12-20", "due:2027-01-01"],
      book: ["pages:320"],
      urgent: ["urgent"],
    });
    expect(await found("#amount<0")).toEqual(["domain", "rent"]);
    expect(await found("#amount<brl-100")).toEqual(["rent"]);
    expect(await found("#pages>=300")).toEqual(["book"]);
    expect(await found("#due<2026-12-20")).toEqual(["rent"]);
    expect(await found("#pages<0|#urgent")).toEqual(["urgent"]);
    expect(await found("#amount<0 -#due<2026-12-10")).toEqual(["domain"]);
    expect(await found("#nothing<0")).toEqual([]);
    expect(await found("#amount<0 rent")).toEqual(["rent"]);
    const { data } = await get(`/api/notes/count?${new URLSearchParams({ q: "#amount<0" })}`);
    expect(data).toEqual({ count: 2 });
  });

  test("abs compares magnitude, negates and joins an OR group", async () => {
    await seed({
      rent: ["amount:brl-1500"],
      salary: ["amount:brl5000"],
      coffee: ["amount:-20"],
      tip: ["amount:20"],
      refund: ["amount:usd-20"],
      urgent: ["urgent"],
    });
    expect(await found("#abs(amount)>=100")).toEqual(["rent", "salary"]);
    expect(await found("#abs(amount)>=brl100")).toEqual(["rent", "salary"]);
    expect(await found("#abs(amount)=20")).toEqual(["coffee", "refund", "tip"]);
    expect(await found("#abs(amount)=brl20")).toEqual([]);
    expect(await found("-#abs(amount)>20")).toEqual(["coffee", "refund", "tip", "urgent"]);
    expect(await found("#abs(amount)>=1000|#urgent")).toEqual(["rent", "salary", "urgent"]);
  });

  test("relative dates are read in the time zone asked for, UTC without one", async () => {
    setSystemTime(new Date("2026-12-13T01:00:00Z"));
    await seed({ yesterday: ["due:2026-12-12"], today: ["due:2026-12-13"] });
    expect(await found("#due<today")).toEqual(["yesterday"]);
    expect(await found("#due<today", { tz: "America/Sao_Paulo" })).toEqual([]);
    expect(await found("#due:this-month", { tz: "America/Sao_Paulo" })).toEqual([
      "today",
      "yesterday",
    ]);
    const bad = await get("/api/notes?tz=Mars/Olympus");
    expect(bad.status).toBe(400);
    expect(bad.data).toMatchObject({ error: "invalidParam" });
  });

  test("a poll is answered again once the day changes, with nothing written", async () => {
    setSystemTime(new Date("2026-12-13T12:00:00Z"));
    await seed({ a: ["due:2026-12-13"] });
    for (const path of ["/api/notes?q=%23due%3Ctoday", "/api/notes/count?q=%23due%3Ctoday"]) {
      setSystemTime(new Date("2026-12-13T12:00:00Z"));
      const etag = (await get(path)).headers.get("etag")!;
      expect((await get(path, { "if-none-match": etag })).status).toBe(304);
      setSystemTime(new Date("2026-12-14T12:00:00Z"));
      expect((await get(path, { "if-none-match": etag })).status).toBe(200);
    }
  });

  test("an export is narrowed by them", async () => {
    await seed({ a: ["n:1"], b: ["n:5"] });
    const { data } = await get(`/api/export?${new URLSearchParams({ q: "#n>3" })}`);
    expect((data as { notes: Note[] }).notes.map((n) => n.title)).toEqual(["b"]);
  });
});

describe("sort", () => {
  test("by a property both ways, a page at a time", async () => {
    await seed({
      none: [],
      ten: ["n:10"],
      two: ["n:2"],
      five: ["n:5", "n:30"],
    });
    expect(await titles({ sort: "n" })).toEqual(["two", "five", "ten", "none"]);
    expect(await titles({ sort: "-n" })).toEqual(["ten", "five", "two", "none"]);
    expect(await titles({ sort: "n", limit: "2", offset: "1" })).toEqual(["five", "ten"]);
    expect(await titles({ sort: "n", q: "#n>2" })).toEqual(["five", "ten"]);
    expect(await titles({ sort: "n", q: "ten" })).toEqual(["ten"]);
  });

  test("by the magnitude of a property, ahead of its sign", async () => {
    await seed({
      none: [],
      small: ["n:3"],
      bigNegative: ["n:-30"],
      mid: ["n:-10"],
      day: ["n:2026-01-01"],
    });
    expect(await titles({ sort: "abs(n)" })).toEqual([
      "small",
      "mid",
      "bigNegative",
      "day",
      "none",
    ]);
    expect(await titles({ sort: "-abs(n)" })).toEqual([
      "bigNegative",
      "mid",
      "small",
      "day",
      "none",
    ]);
    expect(await titles({ sort: "-abs(n)", q: "#abs(n)<20" })).toEqual(["mid", "small"]);
  });

  test("by a column of the table, over every match, a page at a time", async () => {
    server = await testServer();
    const call = apiOn(server.url);
    // Notes made in one millisecond tie on `updated`, and a tie keeps the newest-first order
    // given: each gets its own second so the order of `updated` is the order of creation.
    let second = 0;
    const make = (title: string, body: string, tags: string[] = []) => {
      setSystemTime(new Date(Date.UTC(2026, 11, 13, 12, 0, second++)));
      return call("POST", "/api/notes", { title, body, tags });
    };
    await make("banana", "- [ ] a\n- [ ] b", ["z"]);
    await make("Apple", "- [x] a\n- [ ] b", ["m"]);
    await make("cherry", "plain", ["a"]);
    await make("dates", "- [x] a", []);
    expect(await titles({ sort: "title" })).toEqual(["Apple", "banana", "cherry", "dates"]);
    expect(await titles({ sort: "-title", limit: "2" })).toEqual(["dates", "cherry"]);
    expect(await titles({ sort: "title", limit: "2", offset: "2" })).toEqual(["cherry", "dates"]);
    expect(await titles({ sort: "progress" })).toEqual(["cherry", "banana", "Apple", "dates"]);
    expect(await titles({ sort: "-progress" })).toEqual(["dates", "Apple", "banana", "cherry"]);
    expect(await titles({ sort: "tags" })).toEqual(["dates", "cherry", "Apple", "banana"]);
    expect(await titles({ sort: "-updated" })).toEqual(["dates", "cherry", "Apple", "banana"]);
    expect(await titles({ sort: "updated" })).toEqual(["banana", "Apple", "cherry", "dates"]);
    expect(await titles({ sort: "author" })).toHaveLength(4);
  });

  test("a column's name is the column, even where notes carry a property of that name", async () => {
    await seed({ b: ["updated:1"], a: ["updated:2"] });
    expect(await titles({ sort: "title" })).toEqual(["a", "b"]);
    expect(await titles({ sort: "updated" })).toEqual(["b", "a"]);
  });

  test("a negative limit or offset reads as none given, sorted or not", async () => {
    await seed({ ten: ["n:10"], two: ["n:2"], five: ["n:5"] });
    for (const sort of [{}, { sort: "n" }]) {
      const all = await titles(sort);
      expect(all).toHaveLength(3);
      expect(await titles({ ...sort, limit: "-1" })).toEqual(all);
      expect(await titles({ ...sort, offset: "-1" })).toEqual(all);
    }
  });

  test("a sort that names no property is refused", async () => {
    server = await testServer();
    for (const sort of ["", "-", "--a", "a:b", "abs()", "-abs(a:b)"]) {
      const res = await get(`/api/notes?${new URLSearchParams({ sort })}`);
      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ error: "invalidParam" });
    }
  });
});

describe("the properties in use", () => {
  test("GET /api/properties lists each with its types, the notes using it and its most used values", async () => {
    server = await testServer();
    const call = apiOn(server.url);
    await call("POST", "/api/notes", {
      title: "rent",
      body: "rent",
      tags: ["amount:brl-1500", "category:rent"],
    });
    await call("POST", "/api/notes", {
      title: "pay",
      body: "pay",
      tags: ["amount:brl5000", "category:rent"],
    });
    const gone = await call("POST", "/api/notes", {
      title: "gone",
      body: "gone",
      tags: ["secret:1"],
    });
    await call("DELETE", `/api/notes/${gone.id}`);

    const { status, data } = await get("/api/properties");
    expect(status).toBe(200);
    expect(data).toEqual([
      {
        name: "amount",
        types: ["money"],
        notes: 2,
        values: [
          { value: "brl-1500", count: 1 },
          { value: "brl5000", count: 1 },
        ],
      },
      {
        name: "category",
        types: ["text"],
        notes: 2,
        values: [{ value: "rent", count: 2 }],
      },
    ]);
  });

  test("a poll is answered from the ETag while no note changes", async () => {
    server = await testServer();
    const first = await get("/api/properties");
    const etag = first.headers.get("etag")!;
    const again = await fetch(new URL("/api/properties", server.url), {
      headers: { "if-none-match": etag },
    });
    expect(again.status).toBe(304);
  });
});
