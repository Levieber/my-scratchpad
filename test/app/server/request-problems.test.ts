import { afterAll, beforeAll, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

import { describedBy } from "@/app/server/request-problems";
import type { ErrorBody } from "@/shared/domain/errors";
import type { Problem } from "@/shared/domain/problems";
import { unknownInside } from "@/shared/domain/unknown-names";

let server: TestServer;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.stop());

const send = (path: string, method = "GET", body?: unknown) =>
  fetch(new URL(path, server.url), {
    method,
    ...(body !== undefined && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });

const told = (res: Response) => JSON.parse(res.headers.get("x-pad-problems") ?? "[]") as Problem[];

const refusal = async (res: Response) => {
  const body = (await res.json()) as ErrorBody;
  return { status: res.status, error: body.error, fields: body.problems?.map((p) => p.field) };
};

test("a number that can't be read is refused rather than read as another", async () => {
  for (const [query, field] of [
    ["limit=abc", "limit"],
    ["limit=0", "limit"],
    ["limit=2.5", "limit"],
    ["limit=", "limit"],
    ["offset=-3", "offset"],
  ] as const)
    expect(await refusal(await send(`/api/notes?${query}`))).toEqual({
      status: 400,
      error: "invalidParam",
      fields: [field],
    });
});

test("a refused request lists everything wrong with it, once each", async () => {
  expect(
    (await refusal(await send("/api/notes?limit=x&offset=y&sort=a:b&tz=Mars&formula=z"))).fields,
  ).toEqual(["sort", "limit", "offset", "tz", "formula"]);
  expect(
    (await refusal(await send("/api/activity?since=soon&reviewed=si&limit=x"))).fields,
  ).toEqual(["since", "reviewed", "limit"]);
  expect(
    (await refusal(await send("/api/notes", "POST", { title: 1, body: 2, tags: "a" }))).fields,
  ).toEqual(["title", "body", "tags"]);
  expect((await refusal(await send("/api/views", "POST", { layout: "pie" }))).fields).toEqual([
    "name",
    "query",
    "layout",
  ]);
  const { id } = (await (await send("/api/notes", "POST", { body: "a" })).json()) as { id: string };
  expect(
    (
      await refusal(
        await send(`/api/notes/${id}/replace`, "POST", { edits: [{ old: "", new: 1 }, "x"] }),
      )
    ).fields,
  ).toEqual(["edits[0].old", "edits[0].new", "edits[1]"]);
});

test("a parameter the endpoint doesn't have is told, and the request answered", async () => {
  const res = await send("/api/notes?limt=3&limit=2");
  expect(res.status).toBe(200);
  expect(told(res)).toMatchObject([{ code: "requestUnknown", field: "limt", suggestion: "limit" }]);
  expect((await send("/api/notes?limit=2")).headers.has("x-pad-problems")).toBe(false);
});

test("a field the endpoint doesn't have is told where the saved note or view is answered", async () => {
  const note = await send("/api/notes", "POST", { body: "a", titel: "b" });
  expect(note.status).toBe(201);
  expect(told(note)).toMatchObject([{ field: "titel", suggestion: "title" }]);
  expect(((await note.json()) as { problems: Problem[] }).problems).toEqual(told(note));
  const view = await send("/api/views", "POST", { name: "V", query: "#due<soon", colour: 1 });
  expect(((await view.json()) as { problems: Problem[] }).problems).toMatchObject([
    { code: "requestUnknown", field: "colour" },
    { code: "searchCondition", field: "query" },
  ]);
});

test("a field inside another is told by its path, as far as the API knows what goes there", async () => {
  const { id } = (await (await send("/api/notes", "POST", { body: "a a" })).json()) as {
    id: string;
  };
  const edit = { old: "a", new: "b", replaceAll: true, replace_all: true };
  expect(told(await send(`/api/notes/${id}/replace`, "POST", { edits: [edit] }))).toMatchObject([
    { code: "requestUnknown", field: "edits[0].replaceAll", suggestion: "replace_all" },
  ]);
  // A view keeps the options it doesn't know, for an app newer than the server.
  const options = {
    zoom: 2,
    groupBy: { by: "tags", tags: ["a"], hideNon: true },
    groups: { a: { limt: 1 } },
  };
  const view = await send("/api/views", "POST", { name: "Inside", query: "a", options });
  expect(told(view).map(({ field }) => field)).toEqual([
    "options.groupBy.hideNon",
    "options.groups.a.limt",
  ]);
});

test("a mistake made in every entry of a long list is told a few times", async () => {
  const edits = Array.from({ length: 500 }, () => ({ old: "a", new: "b", x: 1 }));
  const body = { edits };
  const { schema } = describedBy("/api/notes/:id/replace", "POST")!;
  expect(unknownInside(body, schema!, "field")).toHaveLength(20);
});

test("what a header holds is short and in ASCII, whatever was searched", async () => {
  const q = Array.from({ length: 60 }, (_, i) => `#prazo${i}<amanhã`).join(" ");
  const res = await send(`/api/notes?q=${encodeURIComponent(q)}`);
  const header = res.headers.get("x-pad-problems")!;
  expect(header.length).toBeLessThan(3500);
  expect(header).toMatch(/^[ -~]+$/);
  expect(told(res)[0]!.message).toContain("amanhã");
});

test("a list a client already holds is still told what is wrong with its search", async () => {
  const path = "/api/notes?q=autor%3Abob";
  const etag = (await send(path)).headers.get("etag")!;
  const res = await fetch(new URL(path, server.url), { headers: { "if-none-match": etag } });
  expect(res.status).toBe(304);
  expect(told(res)).toMatchObject([{ code: "searchOperator", suggestion: "author:bob" }]);
});

test("an operation's parameters and fields come from its description", () => {
  expect(describedBy("/api/notes/:id/replace", "POST")).toMatchObject({ fields: ["edits"] });
  expect(describedBy("/api/notes", "GET")).toMatchObject({ searches: true });
  expect(describedBy("/nowhere", "GET")).toBeUndefined();
});
