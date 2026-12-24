import { afterEach, describe, expect, test } from "bun:test";

import { apiOn, type TestServer, testServer } from "@test/support";

let server: TestServer | undefined;
afterEach(async () => {
  await server?.stop();
  server = undefined;
});

describe("GET /api/notes/named", () => {
  test("the live note a name is the id of, and those titled so, whatever the title holds", async () => {
    server = await testServer({});
    const { url } = server;
    const api = apiOn(url);
    const make = async (title: string) => (await api("POST", "/api/notes", { title })).id as string;
    const named = async (name: string) =>
      (await fetch(new URL(`/api/notes/named?name=${encodeURIComponent(name)}`, url))).json();
    const flat = await make("Flat #12 in:town");
    const house = await make("🏠");
    const twins = [await make("Twin"), await make("twin")];
    await api("DELETE", `/api/notes/${await make("Gone")}`);

    expect(await named(" flat #12 IN:town ")).toEqual({
      byId: null,
      byTitle: [{ id: flat, title: "Flat #12 in:town" }],
    });
    expect((await named("🏠")).byTitle).toEqual([{ id: house, title: "🏠" }]);
    expect((await named("Twin")).byTitle.map((n: { id: string }) => n.id).toSorted()).toEqual(
      twins.toSorted(),
    );
    expect(await named(flat)).toEqual({
      byId: { id: flat, title: "Flat #12 in:town" },
      byTitle: [],
    });
    expect(await named("Gone")).toEqual({ byId: null, byTitle: [] });
    expect((await fetch(new URL("/api/notes/named", url))).status).toBe(400);
  });

  test("needs the token: it answers titles", async () => {
    server = await testServer({ token: "s3cret" });
    const res = await fetch(new URL("/api/notes/named?name=x", server.url));
    expect(res.status).toBe(401);
  });
});
