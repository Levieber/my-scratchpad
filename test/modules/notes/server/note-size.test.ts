// A request's size limit doesn't bound what the server writes for it: text the note holds can be
// repeated. Each way of doing that stops before the text is made.
import { afterEach, beforeEach, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

import { MAX_GROWN_LENGTH } from "@/modules/notes/domain/note-size";
import type { Note } from "@/shared/domain/domain";

let server: TestServer;
beforeEach(async () => void (server = await testServer()));
afterEach(() => server.stop());

const call = async (method: string, path: string, body?: object) => {
  const res = await fetch(new URL(path, server.url), {
    method,
    headers: { "content-type": "application/json" },
    ...(body && { body: JSON.stringify(body) }),
  });
  return { status: res.status, data: (await res.json()) as Note & { error?: string } };
};
const create = async (input: object) => (await call("POST", "/api/notes", input)).data;
const TOO_LARGE = [413, "noteTooLarge"];

test("edits that double the text stop at the limit, and change nothing", async () => {
  const { id } = await create({ title: "Small", body: "a" });
  const edits = Array.from({ length: 60 }, () => ({ old: "a", new: "aa", replace_all: true }));
  const res = await call("POST", `/api/notes/${id}/replace`, { edits });
  expect([res.status, res.data.error]).toEqual(TOO_LARGE);
  expect((await call("GET", `/api/notes/${id}`)).data.body).toBe("a");
});

test("a note already past the limit can still be edited, unless it grows", async () => {
  const { id } = await create({ title: "Long", body: `b${"a".repeat(MAX_GROWN_LENGTH - 100)}` });
  await call("POST", `/api/notes/${id}/append`, { text: "c".repeat(200) });
  const edit = (next: string) =>
    call("POST", `/api/notes/${id}/replace`, { edits: [{ old: "b", new: next }] });
  expect((await edit("d")).status).toBe(200);
  await call("POST", `/api/notes/${id}/append`, { text: "b" });
  expect((await edit("bb")).status).toBe(413);
});

test("a template that repeats a long title makes no note, on demand or on its day", async () => {
  const template = {
    title: "T".repeat(30_000),
    body: "{{title}}".repeat(100),
    tags: ["kind:template", "every:daily", "next:2026-01-01"],
  };
  const { id } = await create(template);
  const made = await call("POST", "/api/notes", { template: id });
  expect([made.status, made.data.error]).toEqual(TOO_LARGE);
  const now = await call("POST", `/api/recurring/${id}/run`);
  expect([now.status, now.data.error]).toEqual(TOO_LARGE);

  // The account's other rules run; `until:` bounds catch-up to one note in any year.
  await create({
    title: "Fine",
    tags: ["kind:template", "every:yearly", "next:2026-01-01", "until:2026-01-01"],
  });
  const run = await call("POST", "/api/recurring/run");
  expect(run.status).toBe(200);
  const { data } = await call("GET", "/api/notes?q=author:schedule");
  expect((data as unknown as Note[]).map((n) => n.title)).toEqual(["Fine"]);
});

test("a rename that would write a long title into many links changes none", async () => {
  const { id } = await create({ title: "Old" });
  const linking = await create({ title: "Links", body: "[[Old]] ".repeat(100) });
  await call("PATCH", `/api/notes/${id}`, { title: "T".repeat(30_000) });
  const res = await call("POST", `/api/notes/${id}/links/rename`, { from: "Old" });
  expect([res.status, res.data.error]).toEqual(TOO_LARGE);
  expect((await call("GET", `/api/notes/${linking.id}`)).data.body).toBe(linking.body);
});
