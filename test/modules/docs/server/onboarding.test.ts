// The starter notes a new account begins with: whose they are, in which language, and what adding
// them again does to those the person kept, changed or deleted.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { TEST_OWNER, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { Store } from "@/app/storage/store";
import { componentProblems } from "@/modules/blocks/domain/component-problems";
import { componentsInBody, viewsIn } from "@/modules/blocks/domain/components";
import { DOCS_LANGS } from "@/modules/docs/domain/docs";
import {
  type Onboarding,
  ONBOARDING_STEPS,
  STARTER_NAMES,
  type StarterResult,
} from "@/modules/docs/domain/onboarding";
import { starterNotes } from "@/modules/docs/server/starter/notes";
import { sameTitle, targetsIn } from "@/modules/notes/domain/links";
import { parseQuery } from "@/modules/search/domain/query";
import type { Note } from "@/shared/domain/domain";
import { docsNameOf } from "@/shared/domain/pages";

const SETUP = "setup-token-for-starter-notes";
const PASSWORD = "correct-horse-battery";

let server: TestServer;
let owner: string;

const call = async (
  cookie: string | undefined,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) => {
  const res = await fetch(new URL(path, server.url), {
    method,
    headers: {
      origin: server.url.origin,
      ...(cookie && { cookie }),
      ...(body !== undefined && { "content-type": "application/json" }),
      ...headers,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return { res, status: res.status, data: text ? JSON.parse(text) : null };
};
const cookieOf = (res: Response) => res.headers.getSetCookie()[0]!.split(";")[0]!;

const invite = async () =>
  (await call(owner, "POST", "/api/invites", { role_id: "member" })).data.token as string;

const accept = (token: string, username: string, query = "") =>
  call(
    undefined,
    "POST",
    `/api/invites/accept${query}`,
    { username, password: PASSWORD },
    { "x-pad-link": token },
  );

const join = async (username: string, query = "") => {
  const joined = await accept(await invite(), username, query);
  expect(joined.status).toBe(201);
  return { cookie: cookieOf(joined.res), id: joined.data.id as string };
};

const notesOf = async (cookie: string) =>
  (await call(cookie, "GET", "/api/notes?limit=100")).data as Note[];
const addAgain = async (cookie: string, query = "") =>
  (await call(cookie, "POST", `/api/onboarding/starter${query}`)).data as StarterResult;
const idsOf = ({ notes }: StarterResult) =>
  Object.fromEntries(notes.map((n) => [n.name, n.id])) as Record<string, string>;
const madeIn = ({ notes }: StarterResult) => notes.filter((n) => n.created).map((n) => n.name);

const start = async () => {
  server = await testServer({ token: "starter-test", setupToken: SETUP });
  const claimed = await call(undefined, "POST", "/api/auth/setup", {
    setup_token: SETUP,
    ...TEST_OWNER,
  });
  expect(claimed.status).toBe(201);
  owner = cookieOf(claimed.res);
};
beforeAll(start);
afterAll(() => server.stop());

describe("the starter notes' texts", () => {
  test.each([...DOCS_LANGS])("in %s they link to each other and to pages there are", (lang) => {
    const notes = starterNotes(lang);
    expect(notes.map((n) => n.name)).toEqual([...STARTER_NAMES]);
    for (const { title, body, tags } of notes) {
      expect([title, title.length > 0, body.length > 0]).toEqual([title, true, true]);
      for (const target of targetsIn(body))
        expect([target, notes.some((n) => sameTitle(n.title, target))]).toEqual([target, true]);
      for (const [, path] of body.matchAll(/\]\((\/[^)]+)\)/g))
        expect([path, path === "/docs" || docsNameOf(path!) !== null]).toEqual([path, true]);
      expect([title, componentProblems(body)]).toEqual([title, []]);
      expect(tags.every((tag) => /^[^\s,]+$/.test(tag))).toBe(true);
    }
  });

  test.each([...DOCS_LANGS])("in %s the sample board finds its notes, each in a column", (lang) => {
    const notes = starterNotes(lang);
    const [view] = viewsIn(componentsInBody(notes.find((n) => n.name === "board")!.body));
    const { tags } = parseQuery(view!.query!);
    const columns = JSON.stringify(view);
    const found = notes.filter((n) => tags.every((tag) => n.tags.includes(tag)));
    expect(found.map((n) => n.name)).toEqual(["welcome", "links", "tags"]);
    for (const { tags: own } of found)
      expect(columns).toContain(`"${own.find((t) => t.startsWith("status:"))!.slice(7)}"`);
  });
});

describe("a new account", () => {
  test("an invited person starts with the notes, theirs and written by the server", async () => {
    const { cookie } = await join("ana");
    const notes = await notesOf(cookie);
    expect(notes.map((n) => n.title).toSorted()).toEqual(
      starterNotes("en")
        .map((n) => n.title)
        .toSorted(),
    );
    const titled = (name: string) =>
      notes.find((n) => n.title === starterNotes("en").find((s) => s.name === name)!.title)!;
    expect(titled("space").parent_id).toBeNull();
    expect(titled("links").parent_id).toBe(titled("welcome").id);
    for (const note of notes) expect([note.author, note.client]).toEqual(["system", null]);
    expect((await call(cookie, "GET", "/api/activity/count?author=agent")).data).toEqual({
      count: 0,
    });
  });

  test("each account has its own, which no other account sees or changes", async () => {
    const [one, two] = [await join("one"), await join("two")];
    const mine = new Set((await notesOf(one.cookie)).map((n) => n.id));
    const theirs = await notesOf(two.cookie);
    expect(theirs.some((n) => mine.has(n.id))).toBe(false);
    for (const { id } of theirs) await call(two.cookie, "DELETE", `/api/notes/${id}`);
    expect(await notesOf(one.cookie)).toHaveLength(STARTER_NAMES.length);
    expect(madeIn(await addAgain(one.cookie))).toEqual([]);
  });

  test("they are in the language asked for, and one there isn't leaves the invite unused", async () => {
    const token = await invite();
    const refused = await accept(token, "bia", "?lang=fr");
    expect([refused.status, refused.data.error]).toEqual([400, "invalidParam"]);
    const joined = await accept(token, "bia", "?lang=pt-BR");
    expect(joined.status).toBe(201);
    const titles = (await notesOf(cookieOf(joined.res))).map((n) => n.title);
    expect(titles).toContain("Primeiros passos");
  });

  test("the owner who claims a new server starts with them too", async () => {
    expect(await notesOf(owner)).toHaveLength(STARTER_NAMES.length);
  });

  test("the owner of a server that holds notes already gets none", async () => {
    const other = await testServer({ token: "held", setupToken: SETUP });
    try {
      const titles = await other.run(
        Effect.gen(function* () {
          const store = yield* Store;
          yield* store.forUser("owner").create({ title: "Mine" });
          yield* store.setupOwner({ username: "o", passwordHash: "x" }, starterNotes("en"));
          return (yield* store.forUser("owner").list()).map((n) => n.title);
        }),
      );
      expect(titles).toEqual(["Mine"]);
    } finally {
      await other.stop();
    }
  });
});

describe("POST /api/onboarding/starter", () => {
  test("asked again it makes nothing, and keeps what the person changed", async () => {
    const { cookie } = await join("again");
    const ids = idsOf(await addAgain(cookie));
    await call(cookie, "PATCH", `/api/notes/${ids["welcome"]}`, { title: "Mine", body: "changed" });
    const result = await addAgain(cookie, "?lang=pt-BR");
    expect(madeIn(result)).toEqual([]);
    expect(idsOf(result)).toEqual(ids);
    const { data } = await call(cookie, "GET", `/api/notes/${ids["welcome"]}`);
    expect([data.title, data.body]).toEqual(["Mine", "changed"]);
  });

  test("a deleted one is made anew, and what was under it goes under the new one", async () => {
    const { cookie } = await join("deleter");
    const before = idsOf(await addAgain(cookie));
    // Moved by the person, so it stays where they put it.
    await call(cookie, "PATCH", `/api/notes/${before["tags"]}`, { parent_id: null });
    await call(cookie, "DELETE", `/api/notes/${before["space"]}`);
    const result = await addAgain(cookie);
    expect(madeIn(result)).toEqual(["space"]);
    const after = idsOf(result);
    expect(after["space"]).not.toBe(before["space"]);
    const parentOf = async (name: string) =>
      (await call(cookie, "GET", `/api/notes/${after[name]}`)).data.parent_id;
    expect(await parentOf("welcome")).toBe(after["space"]);
    expect(await parentOf("board")).toBe(after["space"]);
    expect(await parentOf("tags")).toBeNull();
  });

  test("one that can't go back under its page, as that would make a loop, stays where it is", async () => {
    const { cookie } = await join("looper");
    const ids = idsOf(await addAgain(cookie));
    await call(cookie, "PATCH", `/api/notes/${ids["links"]}`, { parent_id: ids["welcome"] });
    await call(cookie, "PATCH", `/api/notes/${ids["welcome"]}`, { parent_id: null });
    await call(cookie, "PATCH", `/api/notes/${ids["space"]}`, { parent_id: ids["links"] });
    await call(cookie, "DELETE", `/api/notes/${ids["welcome"]}`);
    const { status, data } = await call(cookie, "POST", "/api/onboarding/starter");
    expect([status, madeIn(data)]).toEqual([200, ["welcome"]]);
  });

  test("a language there isn't is refused", async () => {
    const { status, data } = await call(owner, "POST", "/api/onboarding/starter?lang=fr");
    expect([status, data.error]).toEqual([400, "invalidParam"]);
  });

  test("an account removed for good leaves nothing behind", async () => {
    const { id } = await join("leaver");
    await call(owner, "DELETE", `/api/users/${id}?purge=true`);
    const rows = await server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`SELECT owner_id FROM onboarding WHERE owner_id = ${id}`,
      ),
    );
    expect(rows).toEqual([]);
  });
});

describe("the checklist", () => {
  // A server lets only so many sign up in a while, so these have one of their own.
  beforeAll(async () => {
    await server.stop();
    await start();
  });

  const read = async (cookie: string) =>
    (await call(cookie, "GET", "/api/onboarding")).data as Onboarding;
  const doneOf = ({ steps }: Onboarding) => steps.filter((s) => s.done).map((s) => s.name);
  const patch = (cookie: string, body: unknown) => call(cookie, "PATCH", "/api/onboarding", body);
  const write = async (cookie: string, body: object) =>
    (await call(cookie, "POST", "/api/notes", body)).data as Note;

  test("a new account has every step to do, and its starter notes to do them in", async () => {
    const { cookie } = await join("steps");
    const { steps, dismissed, notes } = await read(cookie);
    expect(steps).toEqual(ONBOARDING_STEPS.map((name) => ({ name, done: false })));
    expect([dismissed, notes.map((n) => n.name)]).toEqual([false, [...STARTER_NAMES]]);
    await call(cookie, "DELETE", `/api/notes/${notes[0]!.id}`);
    expect((await read(cookie)).notes.map((n) => n.name)).toEqual(STARTER_NAMES.slice(1));
  });

  test("the person's writes tick it off, quick edits folded into one revision too", async () => {
    const { cookie } = await join("writer");
    const { id } = await write(cookie, { body: "- [ ] a" });
    expect(doneOf(await read(cookie))).toEqual(["edit"]);
    await call(cookie, "PATCH", `/api/notes/${id}`, { body: "- [x] a" });
    expect(doneOf(await read(cookie))).toEqual(["tick", "edit"]);
    await call(cookie, "PATCH", `/api/notes/${id}`, { tags: ["due:2027-01-01"] });
    await call(cookie, "POST", `/api/notes/${id}/append`, { text: "[[Elsewhere]]" });
    expect(doneOf(await read(cookie))).toEqual(["tick", "edit", "tag", "link"]);
  });

  test("a finished step stays finished when what finished it is gone for good", async () => {
    const { cookie } = await join("purger");
    const { id } = await write(cookie, { body: "a", tags: ["b"] });
    await call(cookie, "DELETE", `/api/notes/${id}`);
    await call(cookie, "DELETE", `/api/trash/notes/${id}`);
    expect(doneOf(await read(cookie))).toEqual(["edit", "tag"]);
  });

  test("an agent's writes, and another account's, finish nothing", async () => {
    const [mine, theirs] = [await join("watcher"), await join("neighbour")];
    const all = { body: "- [x] a [[b]]", tags: ["c"] };
    const { data } = await call(mine.cookie, "POST", "/api/tokens", {
      name: "claude",
      author: "token",
      scopes: ["notes:read:self", "notes:write:self"],
      expires_in: "1h",
    });
    const made = await call(undefined, "POST", "/api/notes", all, {
      authorization: `Bearer ${data.token}`,
    });
    expect([made.status, made.data.author]).toEqual([201, "claude"]);
    await write(theirs.cookie, all);
    await patch(theirs.cookie, { done: ["search"], dismissed: true });
    expect(await read(mine.cookie)).toMatchObject({ dismissed: false });
    expect(doneOf(await read(mine.cookie))).toEqual([]);
  });

  test("the last step closes it, and reopened it is still all done", async () => {
    const { cookie } = await join("finisher");
    await write(cookie, { body: "- [x] a", tags: ["c"] });
    expect((await patch(cookie, { done: ["link"] })).data.dismissed).toBe(false);
    const { data } = await patch(cookie, { done: ["search"] });
    expect([doneOf(data), data.dismissed]).toEqual([[...ONBOARDING_STEPS], true]);
    const reopened = (await patch(cookie, { dismissed: false })).data;
    expect([doneOf(reopened), reopened.dismissed]).toEqual([[...ONBOARDING_STEPS], false]);
    await write(cookie, { body: "more" });
    expect((await read(cookie)).dismissed).toBe(false);
  });

  test("closed, it goes on counting, for when it is reopened", async () => {
    const { cookie } = await join("closer");
    await patch(cookie, { dismissed: true });
    await write(cookie, { body: "a" });
    const now = await read(cookie);
    expect([now.dismissed, doneOf(now)]).toEqual([true, ["edit"]]);
  });

  test("an account from before there was one reads as closed until it asks", async () => {
    const { cookie, id } = await join("veteran");
    await server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`DELETE FROM onboarding WHERE owner_id = ${id}`,
      ),
    );
    await write(cookie, { body: "- [x] a" });
    await patch(cookie, { done: ["search"] });
    const before = await read(cookie);
    expect([before.dismissed, doneOf(before), before.notes]).toEqual([true, [], []]);
    const { data } = await patch(cookie, { dismissed: false });
    expect([data.dismissed, doneOf(data)]).toEqual([false, []]);
  });

  test("who polls it hears of every change to it", async () => {
    const { cookie } = await join("poller");
    const etag = async () =>
      (await call(cookie, "GET", "/api/onboarding")).res.headers.get("etag")!;
    let held = await etag();
    const same = { "if-none-match": held };
    expect((await call(cookie, "GET", "/api/onboarding", undefined, same)).status).toBe(304);
    for (const body of [{ done: ["search"] }, { dismissed: true }, { dismissed: false }]) {
      await patch(cookie, body);
      const now = await etag();
      expect(now).not.toBe(held);
      held = now;
    }
  });

  test.each([
    [{}],
    [[]],
    [{ dismissed: "yes" }],
    [{ done: "link" }],
    // Only what no write shows can be reported.
    [{ done: ["tick"] }],
    [{ done: ["link"], dismissed: null }],
  ])("%j is refused, and changes nothing", async (body) => {
    const before = await read(owner);
    const { status, data } = await patch(owner, body);
    expect([status, data.error]).toEqual([400, "invalidBody"]);
    expect(await read(owner)).toEqual(before);
  });
});
