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

const totals = (params: Record<string, string | string[]>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    for (const v of [value].flat()) search.append(key, v);
  return call("GET", `/api/totals?${search}`);
};

describe("GET /api/totals", () => {
  test("totals every match, not one page, with each currency apart", async () => {
    await bill("brl-10");
    await bill("brl-5.50");
    await bill("usd20");
    const { status, data } = await totals({
      q: "#bill",
      total: ["Spent = sum(amount)", "Bills = count()"],
      limit: "1",
    });
    expect(status).toBe(200);
    expect(data.totals).toEqual([
      {
        name: "Spent",
        value: {
          type: "money",
          amounts: [
            { currency: "brl", amount: "-15.50" },
            { currency: "usd", amount: "20.00" },
          ],
        },
      },
      { name: "Bills", value: { type: "number", number: 3 } },
    ]);
    expect(data.groups).toEqual([]);
  });

  test("groups by a prefix and by month, with the notes without one last", async () => {
    await bill("brl-10", ["category:food", "date:2026-02-03"]);
    await bill("brl-20", ["category:food", "date:2026-01-09"]);
    await bill("brl-5", ["category:fun"]);
    const byCategory = await totals({
      q: "#bill",
      total: "n = sum(amount)",
      group: "category:",
    });
    expect(byCategory.data.by).toBe("prefix");
    expect(byCategory.data.groups.map((g: any) => g.key)).toEqual(["food", "fun"]);
    expect(byCategory.data.groups[0].totals[0].value.amounts[0].amount).toBe("-30.00");
    const byMonth = await totals({ q: "#bill", total: "n = count()", group: "month:date" });
    expect(byMonth.data.by).toBe("month");
    expect((await totals({ q: "#bill", total: "n = count()" })).data).not.toHaveProperty("by");
    expect(byMonth.data.groups.map((g: any) => [g.key, g.totals[0].value.number])).toEqual([
      ["2026-02", 1],
      ["2026-01", 1],
      [null, 1],
    ]);
  });

  test("a total over another search follows the group with match", async () => {
    await bill("brl-30", ["category:food"]);
    await call("POST", "/api/notes", {
      body: "limit",
      tags: ["budget", "category:food", "limit:brl100"],
    });
    const { data } = await totals({
      q: "#bill",
      group: "category:",
      total: 'Left = total("#budget", sum(limit), match: "category") + sum(amount)',
    });
    expect(data.groups[0].totals[0].value.amounts).toEqual([{ currency: "brl", amount: "70.00" }]);
  });

  test("another search stays in the Space of the first", async () => {
    const space = async (title: string) =>
      (await call("POST", "/api/notes", { title, body: title, tags: ["kind:space"] })).data;
    const note = async (parent_id: string, tags: string[]) =>
      call("POST", "/api/notes", { body: "n", tags, parent_id });
    const home = await space("Home");
    const work = await space("Work");
    await note(home.id, ["bill", "amount:brl-30", "category:food"]);
    await note(home.id, ["budget", "category:food", "limit:brl100"]);
    await note(work.id, ["budget", "category:food", "limit:brl900"]);
    const { data } = await totals({
      q: "#bill",
      space: home.id,
      group: "category:",
      total: 'Left = total("#budget", sum(limit), match: "category") + sum(amount)',
    });
    expect(data.groups[0].totals[0].value.amounts).toEqual([{ currency: "brl", amount: "70.00" }]);
  });

  test("totals read any numbers, not only money: hours and completion per project", async () => {
    const task = (tags: string[]) =>
      call("POST", "/api/notes", { body: "t", tags: ["task", ...tags] });
    await task(["project:site", "hours:3", "status:done"]);
    await task(["project:site", "hours:2.5", "status:todo"]);
    await task(["project:app", "hours:4", "status:done"]);
    const { data } = await totals({
      q: "#task",
      group: "project:",
      total: ["Hours = sum(hours)", 'Done = percent(count(status == "done"), count())'],
    });
    const byGroup = Object.fromEntries(
      data.groups.map((g: { key: string; totals: { name: string; value: unknown }[] }) => [
        g.key,
        Object.fromEntries(g.totals.map((x) => [x.name, x.value])),
      ]),
    );
    expect(byGroup["site"]?.["Hours"]).toEqual({ type: "number", number: 5.5 });
    expect(byGroup["site"]?.["Done"]).toEqual({ type: "number", number: 50 });
    expect(byGroup["app"]?.["Done"]).toEqual({ type: "number", number: 100 });
  });

  test("notes in the trash are left out", async () => {
    const gone = (await bill("brl-10")).data;
    await call("DELETE", `/api/notes/${gone.id}`);
    expect((await totals({ total: "count()" })).data.totals[0].value.number).toBe(0);
  });

  test("a bad formula is a 400 invalidFormula with its position", async () => {
    const bad = await totals({ total: "Spent = sum(amount) + " });
    expect([bad.status, bad.data.error, bad.data.position]).toEqual([400, "invalidFormula", 22]);
    await bill("brl-1");
    await bill("usd1");
    const mixed = await totals({ total: "Sum = brl 1 + usd 1" });
    expect([mixed.status, mixed.data.error]).toEqual([400, "invalidFormula"]);
    expect((await totals({ total: "n = count()", group: "nonsense" })).status).toBe(400);
  });
});
