import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

import type { Note } from "@/shared/domain/domain";

let server: TestServer;
const api = (path: string, init?: RequestInit) => fetch(new URL(path, server.url), init);

beforeAll(async () => {
  server = await testServer();
});

afterAll(() => server.stop());

const create = async (body: Record<string, unknown>) => {
  const res = await api("/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as Note;
};

const titles = async (path: string) =>
  ((await (await api(path)).json()) as Note[]).map((n) => n.title).toSorted();

describe("pages of records", () => {
  test("their notes, at any depth, leave everyday lists but not pages, searches or views", async () => {
    const ledger = await create({ title: "Ledger", tags: ["kind:records"] });
    const month = await create({ title: "March", parent_id: ledger.id });
    await create({ title: "Coffee", parent_id: month.id, tags: ["expense"] });
    await create({ title: "Notebook", tags: ["expense"] });

    expect(await titles("/api/notes")).toEqual(["Ledger", "Notebook"]);
    expect(await titles("/api/notes?space=none")).toEqual(["Ledger", "Notebook"]);
    expect(await titles("/api/notes?records=true")).toEqual([
      "Coffee",
      "Ledger",
      "March",
      "Notebook",
    ]);
    // Under their page, or at depth in it.
    expect(await titles(`/api/notes?parent=${ledger.id}`)).toEqual(["March"]);
    expect(await titles(`/api/notes?q=${encodeURIComponent("in:Ledger")}`)).toEqual([
      "Coffee",
      "March",
    ]);
    // Any search with a criterion.
    expect(await titles(`/api/notes?q=${encodeURIComponent("#expense")}`)).toEqual([
      "Coffee",
      "Notebook",
    ]);
    expect(await titles("/api/notes?q=coffee")).toEqual(["Coffee"]);
    const count = (await (await api("/api/notes/count")).json()) as { count: number };
    expect(count.count).toBe(2);
    expect(
      ((await (await api("/api/notes/count?records=true")).json()) as { count: number }).count,
    ).toBe(4);
  });

  test("a record page in the trash lets its notes surface; a bare tag marks nothing", async () => {
    const book = await create({ title: "Readings", tags: ["kind:records"] });
    await create({ title: "Reading one", parent_id: book.id });
    const bare = await create({ title: "Bare", tags: ["record"] });
    await create({ title: "Under bare", parent_id: bare.id });
    const before = await titles("/api/notes");
    expect(before).not.toContain("Reading one");
    expect(before).toContain("Under bare");

    await api(`/api/notes/${book.id}`, { method: "DELETE" });
    expect(await titles("/api/notes")).toContain("Reading one");
    await api(`/api/notes/${book.id}/restore`, { method: "POST" });
    expect(await titles("/api/notes")).not.toContain("Reading one");
  });

  test("an invalid flag is refused, and the export keeps the records", async () => {
    expect((await api("/api/notes?records=maybe")).status).toBe(400);
    const exported = (await (await api("/api/export")).json()) as { notes: Note[] };
    expect(exported.notes.map((n) => n.title)).toContain("Coffee");
  });
});
