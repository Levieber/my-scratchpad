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
      link: { id: flat, title: "Flat #12 in:town" },
    });
    expect((await named("🏠")).byTitle).toEqual([{ id: house, title: "🏠" }]);
    expect((await named("Twin")).byTitle.map((n: { id: string }) => n.id).toSorted()).toEqual(
      twins.toSorted(),
    );
    expect(await named(flat)).toEqual({
      byId: { id: flat, title: "Flat #12 in:town" },
      byTitle: [],
      link: { id: flat, title: "Flat #12 in:town" },
    });
    expect(await named("Gone")).toEqual({ byId: null, byTitle: [], link: null });
    expect((await fetch(new URL("/api/notes/named", url))).status).toBe(400);
  });

  test("`link` is the note GET /api/notes/{id}/links says a link to the name opens", async () => {
    server = await testServer({});
    const { url } = server;
    const api = apiOn(url);
    const make = async (note: object) => (await api("POST", "/api/notes", note)).id as string;
    const byId = await make({ id: "Packing-list", title: "Clothes" });
    await make({ title: "packing-LIST" });
    const older = await make({ title: "Twin" });
    const newer = await make({ title: "twin" });
    // The latest updated, not the latest made.
    await api("PATCH", `/api/notes/${older}`, { body: "changed" });
    const symbols = await make({ title: "???" });
    const targets = ["Packing-list", "packing-list", "Twin", "???", "Nobody"];
    const host = await make({ title: "Host", body: targets.map((t) => `[[${t}]]`).join(" ") });

    const links = (await api("GET", `/api/notes/${host}/links`)) as unknown as {
      note: { id: string } | null;
    }[];
    const answers = await Promise.all(
      targets.map(
        async (t) => (await api("GET", `/api/notes/named?name=${encodeURIComponent(t)}`)).link,
      ),
    );
    expect(answers).toEqual(links.map((l) => l.note));
    expect(answers[0].id).toBe(byId);
    // In other capitals it is a title, not that note's id.
    expect(answers[1].id).not.toBe(byId);
    expect(answers[2].id).toBe(older);
    expect(answers[2].id).not.toBe(newer);
    expect(answers[3].id).toBe(symbols);
    expect(answers[4]).toBeNull();
    expect((await api("GET", "/api/notes/named?name=%20")).link).toBeNull();
  });

  test("needs the token: it answers titles", async () => {
    server = await testServer({ token: "s3cret" });
    const res = await fetch(new URL("/api/notes/named?name=x", server.url));
    expect(res.status).toBe(401);
  });
});
