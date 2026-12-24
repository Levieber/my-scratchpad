import { afterEach, describe, expect, test } from "bun:test";

import { apiOn, type TestServer, testServer } from "@test/support";

let server: TestServer | undefined;
afterEach(async () => {
  await server?.stop();
  server = undefined;
});

const start = async () => {
  server = await testServer({});
  return { url: server.url, api: apiOn(server.url) };
};

const history = async (url: URL, id: string, query = "", name = "rent") => {
  const res = await fetch(new URL(`/api/notes/${id}/properties/${name}/history${query}`, url));
  return { status: res.status, data: await res.json() };
};

// Saves by one author within minutes are one revision, so each step here has its own author.
async function rent() {
  const { url, api } = await start();
  const note = await api("POST", "/api/notes", { body: "Rent", tags: ["rent:brl2000"] }, "ana");
  const save = (body: string, tags: string[], author: string) =>
    api("PATCH", `/api/notes/${note.id}`, { body, tags }, author);
  await save("Rent, due on the 5th", ["rent:brl2000"], "bo");
  await save("Rent", ["rent:brl2100", "effective:2025-03-01"], "cy");
  await save("Rent", ["home"], "dee");
  await save("Rent", ["rent:brl2250.50"], "cy");
  return { url, api, id: note.id as string };
}

const day = () => new Date().toISOString().slice(0, 10);

describe("GET /api/notes/{id}/properties/{name}/history", () => {
  test("each change of the value, newest first, with its delta, date and author", async () => {
    const { url, id } = await rent();
    const { status, data } = await history(url, id);
    expect(status).toBe(200);
    expect(data.map((r: any) => [r.value, r.delta, r.date, r.author])).toEqual([
      ["brl2250.50", null, day(), "cy"],
      [null, null, day(), "dee"],
      ["brl2100", "brl100.00", day(), "cy"],
      ["brl2000", null, day(), "ana"],
    ]);
    const rev = await fetch(new URL(`/api/notes/${id}/revisions/${data[2].revision}`, url));
    expect((await rev.json()).tags).toContain("rent:brl2100");
  });

  test("reads the name in any case", async () => {
    const { url, id } = await rent();
    expect((await history(url, id, "", "Rent")).data).toHaveLength(4);
  });

  test("date, since, until, author, order and limit", async () => {
    const { url, id } = await rent();
    const values = async (query: string) =>
      (await history(url, id, query)).data.map((r: any) => r.value);
    const dated = await history(url, id, "?date=effective&order=asc");
    expect(dated.data[0]).toMatchObject({ value: "brl2100", date: "2025-03-01" });
    expect(await values("?date=effective&until=2025-12-31")).toEqual(["brl2100"]);
    expect(await values("?date=effective&since=this-year&tz=America/Sao_Paulo")).toEqual([
      "brl2250.50",
      null,
      "brl2000",
    ]);
    expect(await values("?author=cy")).toEqual(["brl2250.50", "brl2100"]);
    expect(await values("?order=asc&limit=2")).toEqual(["brl2000", "brl2100"]);
  });

  test("a schedule moving next: on adds no row for the amount", async () => {
    const { url, api } = await start();
    const template = await api("POST", "/api/notes", {
      title: "Rent",
      tags: ["kind:template", "every:monthly", "next:2026-01-05", "amount:brl2000"],
    });
    await api("POST", `/api/recurring/${template.id}/run`, undefined, "ana");
    const { data } = await history(url, template.id, "", "amount");
    expect(data.map((r: any) => r.value)).toEqual(["brl2000"]);
    const next = await history(url, template.id, "?author=ana", "next");
    expect(next.data.map((r: any) => r.value)).toEqual(["2026-02-05"]);
  });

  test("a note without the property has no rows", async () => {
    const { url, id } = await rent();
    expect((await history(url, id, "", "deposit")).data).toEqual([]);
  });

  test("404 for a missing or deleted note", async () => {
    const { url, api, id } = await rent();
    expect((await history(url, "nothing-here")).status).toBe(404);
    await api("DELETE", `/api/notes/${id}`);
    expect((await history(url, id)).data.error).toBe("noteNotFound");
  });

  test("400 for a parameter it can't read", async () => {
    const { url, id } = await rent();
    for (const query of [
      "?since=soon",
      "?until=2026-02-30",
      "?order=up",
      "?limit=0",
      "?limit=x",
      "?tz=Mars",
      "?date=a:b",
    ])
      expect((await history(url, id, query)).data.error).toBe("invalidParam");
    expect((await history(url, id, "", "a%3Ab")).data.error).toBe("invalidParam");
  });

  test("304 while nothing changed", async () => {
    const { url, id } = await rent();
    const address = new URL(`/api/notes/${id}/properties/rent/history`, url);
    const etag = (await fetch(address)).headers.get("etag")!;
    expect((await fetch(address, { headers: { "if-none-match": etag } })).status).toBe(304);
  });
});
