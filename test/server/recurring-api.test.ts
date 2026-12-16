import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

import type { Note, RecurringRule } from "@/shared/domain";

let server: TestServer;
const api = (path: string, init?: RequestInit) => fetch(new URL(path, server.url), init);
const post = (path: string, body?: unknown, author?: string) =>
  api(path, {
    method: "POST",
    headers: {
      ...(body !== undefined && { "content-type": "application/json" }),
      ...(author && { "x-pad-author": author }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.stop());

const template = async (tags: string[]) => {
  const res = await post("/api/notes", {
    title: "Pay {{date}}",
    body: "due",
    tags: ["kind:template", ...tags],
  });
  expect(res.status).toBe(201);
  return (await res.json()) as Note;
};

describe("recurring notes API", () => {
  test("lists rules, runs what is due once, and skips", async () => {
    const tpl = await template(["every:daily", "next:2020-01-01", "until:2020-01-02"]);
    const listed = (await (await api("/api/recurring")).json()) as RecurringRule[];
    expect(listed).toEqual([
      {
        id: tpl.id,
        title: "Pay {{date}}",
        cycle: "daily",
        next: "2020-01-01",
        until: "2020-01-02",
        tz: null,
        target: null,
        problem: null,
      },
    ]);

    const ran = await post("/api/recurring/run");
    expect(ran.status).toBe(200);
    const { created } = (await ran.json()) as { created: Note[] };
    expect(created.map((n) => n.title)).toEqual(["Pay 2020-01-01", "Pay 2020-01-02"]);
    expect(created[0]!.author).toBe("schedule");

    // The rule has ended; running again makes nothing.
    expect(
      ((await (await post("/api/recurring/run")).json()) as { created: Note[] }).created,
    ).toEqual([]);

    const later = await template(["every:weekly", "next:2999-01-01"]);
    const skipped = await post(`/api/recurring/${later.id}/skip`, undefined, "ana");
    expect(skipped.status).toBe(200);
    expect(((await skipped.json()) as Note).tags).toContain("next:2999-01-08");
  });

  test("create now makes one note; refused as 409 when into: is nowhere", async () => {
    const tpl = await template(["every:weekly", "next:2999-01-01"]);
    const res = await post(`/api/recurring/${tpl.id}/run`, undefined, "ana");
    expect(res.status).toBe(200);
    const { created } = (await res.json()) as { created: Note[] };
    expect(created.map((n) => n.title)).toEqual(["Pay 2999-01-01"]);
    const lost = await template(["every:weekly", "next:2999-01-01", "into:nowhere-at-all"]);
    const refused = await post(`/api/recurring/${lost.id}/run`);
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: string }).error).toBe("recurringTargetMissing");
  });

  test("skipping a note that is not a rule is 404 recurringNotFound", async () => {
    const plain = (await (await post("/api/notes", { body: "plain" })).json()) as Note;
    const res = await post(`/api/recurring/${plain.id}/skip`);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toBe("recurringNotFound");
  });

  test("a rule whose into: names no live page is listed with a problem and warned about, not run", async () => {
    const tpl = await template(["every:daily", "next:2020-01-01", "into:nowhere-at-all"]);
    const listed = (await (await api("/api/recurring")).json()) as RecurringRule[];
    expect(listed.find((r) => r.id === tpl.id)?.problem).toBe("into");
    const { created } = (await (await post("/api/recurring/run")).json()) as { created: Note[] };
    expect(created).toEqual([]);
    expect(
      server.logs.some(
        (l) => l.level === "WARN" && JSON.stringify(l.message).includes("names no live page"),
      ),
    ).toBe(true);
  });

  test("answers 304 while nothing was written", async () => {
    const first = await api("/api/recurring");
    const again = await api("/api/recurring", {
      headers: { "if-none-match": first.headers.get("etag")! },
    });
    expect(again.status).toBe(304);
  });
});
