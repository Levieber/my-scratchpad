// A credential limited to a tag, over HTTP: what it is refused, what its ETags give away, and the
// files it opens. What its reads of notes find is limit-laws.test.ts's.
import { afterAll, beforeAll, expect, test } from "bun:test";

import { memoryBucket, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { Store } from "@/app/storage/store";
import type { TokenLimit } from "@/modules/access/domain/limit";
import { MEMBER_SCOPES } from "@/modules/access/domain/scopes";
import { hashOpaqueToken } from "@/modules/access/server/auth";
import { DEFAULT_OWNER_ID } from "@/modules/access/storage/users";

const WHOLE = "whole-account-token";
// Each made with every scope of a member: the limit alone must keep them to reading.
const LIMITS: Record<string, TokenLimit> = {
  published: { tag: "status:published" },
  blog: { tag: "blog" },
};
let server: TestServer;

beforeAll(async () => {
  server = await testServer({ token: WHOLE, bucket: memoryBucket().bucket });
  await server.run(
    Effect.gen(function* () {
      const store = yield* Store;
      for (const name of Object.keys(LIMITS))
        yield* store.createToken({
          owner_id: DEFAULT_OWNER_ID,
          name,
          token_hash: hashOpaqueToken(name),
          scopes: MEMBER_SCOPES,
          author: null,
          caller: null,
          allowed_clients: [],
          expires_at: null,
        });
      const use = store.usePersonalToken;
      store.usePersonalToken = (hash) =>
        Effect.map(
          use(hash),
          Option.map((row) => ({ ...row, limit: LIMITS[row.name] ?? null })),
        );
    }),
  );
});
afterAll(() => server.stop());

const call = (token: string, path: string, init: RequestInit = {}) =>
  fetch(new URL(path, server.url), {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) },
  });
const send = (token: string, method: string, path: string, body: unknown) =>
  call(token, path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const make = async (note: { title: string; body?: string; tags?: string[] }): Promise<string> =>
  (await (await send(WHOLE, "POST", "/api/notes", note)).json()).id;
const refusal = async (res: Response) => {
  const { request_id: _, ...body } = await res.json();
  return [res.status, body];
};

test("a note is there while it has the tag, and gone from every answer once it doesn't", async () => {
  const id = await make({ title: "Launch", tags: ["status:draft"] });
  const found = async () => [
    (await call("published", `/api/notes/${id}`)).status,
    (await (await call("published", "/api/notes?q=Launch")).json()).length,
    (await (await call("published", "/api/notes/count?q=Launch")).json()).count,
  ];
  expect(await found()).toEqual([404, 0, 0]);
  await send(WHOLE, "PATCH", `/api/notes/${id}`, { tags: ["status:published"] });
  expect(await found()).toEqual([200, 1, 1]);
  const etag = (await call("published", `/api/notes/${id}`)).headers.get("etag")!;
  await send(WHOLE, "PATCH", `/api/notes/${id}`, { tags: ["status:draft"] });
  expect(await found()).toEqual([404, 0, 0]);
  const again = await call("published", `/api/notes/${id}`, { headers: { "if-none-match": etag } });
  expect(again.status).toBe(404);
});

test("history is refused the same for a note it reads, one it can't, and one that isn't there", async () => {
  const seen = await make({ title: "Seen", tags: ["status:published", "amount:1"] });
  const hidden = await make({ title: "Unseen", tags: ["amount:1"] });
  for (const part of ["revisions", "revisions/1", "diff", "properties/amount/history"]) {
    const answers = [];
    for (const id of [seen, hidden, "no-such-note"])
      answers.push(await refusal(await call("published", `/api/notes/${id}/${part}`)));
    expect(answers[0]![0]).toBe(403);
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
    expect((await call(WHOLE, `/api/notes/${seen}/revisions`)).status).toBe(200);
  }
});

test("a formula that reads history is refused, and a 304 never stands in for it", async () => {
  const formulas = ["history_first(amount)", 'history("Unseen", "amount", "today")'];
  for (const formula of formulas)
    for (const path of [
      `/api/totals?${new URLSearchParams({ total: `x = sum(y)`, formula: `y = ${formula}` })}`,
      `/api/notes?${new URLSearchParams({ formula: `y = ${formula}` })}`,
    ]) {
      const res = await call("published", path, { headers: { "if-none-match": "*" } });
      expect([path, res.status]).toEqual([path, 403]);
    }
  expect((await call("published", "/api/totals?total=x%20%3D%20count()")).status).toBe(200);
});

test("scopes it was made with beyond reading notes and files are not held", async () => {
  const id = await make({ title: "Kept", tags: ["status:published"] });
  const refused = [
    send("published", "POST", "/api/notes", { title: "New", tags: ["status:published"] }),
    send("published", "PATCH", `/api/notes/${id}`, { title: "Changed" }),
    call("published", `/api/notes/${id}`, { method: "DELETE" }),
    call("published", "/api/files?name=a.txt", { method: "POST", body: "hello" }),
    call("published", "/api/activity"),
    call("published", "/api/export"),
    call("published", "/api/shares"),
    call("published", "/api/trash"),
    call("published", "/api/views"),
    call("published", "/api/tokens"),
    call("published", "/api/onboarding"),
  ];
  expect((await Promise.all(refused)).map((r) => r.status)).toEqual(refused.map(() => 403));
  expect((await (await call(WHOLE, `/api/notes/${id}`)).json()).title).toBe("Kept");
});

test("an ETag says nothing of hidden notes, and stands for one limit only", async () => {
  await make({ title: "Both", tags: ["status:published", "blog"] });
  const tagOf = async (token: string, path: string) =>
    (await call(token, path)).headers.get("etag")!;
  for (const path of ["/api/pins", "/api/tags", "/api/notes?q=Both", "/api/spaces"]) {
    const before = await tagOf("published", path);
    await make({ title: "Hidden change", tags: ["private"] });
    expect([path, await tagOf("published", path)]).toEqual([path, before]);
    const held = { headers: { "if-none-match": before } };
    expect((await call("published", path, held)).status).toBe(304);
    expect((await call("blog", path, held)).status).toBe(200);
  }
  const [both] = await (await call(WHOLE, "/api/notes?q=Both")).json();
  const one = `/api/notes/${both.id}`;
  const held = { headers: { "if-none-match": await tagOf("published", one) } };
  expect((await call("published", one, held)).status).toBe(304);
  expect((await call("blog", one, held)).status).toBe(200);
});

test("a file opens only while a note it reads mentions that very file", async () => {
  const upload = async (id: string) =>
    (await call(WHOLE, `/api/files?name=a.txt&id=${id}`, { method: "POST", body: id })).status;
  for (const id of ["shown-file-1", "shown-file", "secret-file", "trashed-file", "unused-file"])
    expect(await upload(id)).toBe(201);
  // `shown-file` is how the address of `shown-file-1` starts, and isn't mentioned itself.
  const shown = await make({
    title: "With a file",
    body: "[a](/api/files/shown-file-1)",
    tags: ["status:published"],
  });
  await make({ title: "Private", body: "[a](/api/files/secret-file)" });
  const trashed = await make({
    title: "Thrown away",
    body: "[a](/api/files/trashed-file)",
    tags: ["status:published"],
  });
  await call(WHOLE, `/api/notes/${trashed}`, { method: "DELETE" });

  // A title is part of a note's text, as it is for keeping a file.
  expect(await upload("titled-file")).toBe(201);
  const titled = await make({ title: "/api/files/titled-file", tags: ["status:published"] });
  expect((await call("published", "/api/files/titled-file")).status).toBe(200);
  await call(WHOLE, `/api/notes/${titled}`, { method: "DELETE" });

  const list = await (await call("published", "/api/files")).json();
  expect(list.files.map((f: { id: string }) => f.id)).toEqual(["shown-file-1"]);
  expect(list.files[0].used_in.map((u: { id: string }) => u.id)).toEqual([shown]);
  expect([list.used_bytes, list.removed]).toEqual(["shown-file-1".length, []]);

  const open = async (id: string) => (await call("published", `/api/files/${id}`)).status;
  for (const id of ["shown-file", "secret-file", "trashed-file", "unused-file"])
    expect([id, await open(id)]).toEqual([id, 404]);
  const res = await call("published", "/api/files/shown-file-1");
  expect([res.status, res.headers.get("cache-control")]).toEqual([200, "private, no-cache"]);
  const whole = await call(WHOLE, "/api/files/shown-file-1");
  expect(whole.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");

  // Its earlier version still mentions the file, which is history.
  await send(WHOLE, "PATCH", `/api/notes/${shown}`, { body: "nothing" });
  expect(await open("shown-file-1")).toBe(404);
});

test("the playground and the components' examples, which read no account, still run", async () => {
  const tried = await send("published", "POST", "/api/playground", {
    query: "#a",
    notes: [{ title: "Sample", tags: ["a"] }],
  });
  expect([tried.status, (await tried.json()).found]).toEqual([
    200,
    [{ title: "Sample", tags: ["a"] }],
  ]);
  expect((await call("published", "/api/components/pad-view/previews")).status).toBe(200);
});
