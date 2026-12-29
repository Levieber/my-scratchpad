import { afterEach, describe, expect, setSystemTime, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { ActivityEntry } from "@/modules/activity/domain/activity";
import { withoutComponents } from "@/modules/sharing/server/shared-body";
import type { Note, Share, SharedNote, SharePreview, ShareResult } from "@/shared/domain/domain";
import { LINK_HEADER } from "@/shared/domain/pages";

let server: TestServer | undefined;

afterEach(async () => {
  setSystemTime();
  await server?.stop();
  server = undefined;
});

const TOKEN = "s3cret";
const auth = { authorization: `Bearer ${TOKEN}` };

/** Calls the API as its owner (with the token), unless `headers` says otherwise. */
async function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = auth,
) {
  server ??= await testServer({ token: TOKEN });
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { ...headers, "content-type": "application/json" };
  }
  const res = await fetch(new URL(path, server.url), init);
  const text = await res.text();
  return { status: res.status, headers: res.headers, data: text ? JSON.parse(text) : null };
}

/** What anyone with the link gets, without the token. */
const visit = (path: string) => {
  const [token, query] = path.replace(/^\/s[/#]/, "").split("?");
  return call("GET", query ? `/api/shared/note?${query}` : "/api/shared/note", undefined, {
    [LINK_HEADER]: token!,
  });
};

const post = async (body: string, tags: string[] = []) =>
  (await call("POST", "/api/notes", { body, tags })).data as Note;

const share = async (id: string, body?: unknown) => {
  const res = await call("POST", `/api/notes/${id}/share`, body);
  return { status: res.status, ...(res.data as ShareResult) };
};

describe("reading a shared note with the secret in a header", () => {
  const read = (secret?: string) =>
    call(
      "GET",
      "/api/shared/note",
      undefined,
      secret === undefined ? {} : { [LINK_HEADER]: secret },
    );

  test("answers as the link's own address does, kept nowhere", async () => {
    const { id } = await post("# Trip plan");
    const { share: made } = await share(id);
    const res = await read(made.token);
    expect(res.status).toBe(200);
    expect(res.data).toEqual((await visit(made.path)).data);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  test("is not found without a secret, with a wrong one, or once revoked", async () => {
    const { id } = await post("# Trip plan");
    const { share: made } = await share(id);
    await call("DELETE", `/api/notes/${id}/share`);
    for (const secret of [undefined, "short", "x".repeat(43), made.token]) {
      const res = await read(secret);
      expect([res.status, res.data.error]).toEqual([404, "shareNotFound"]);
    }
  });
});

describe("links made with the secret in the path", () => {
  test("keep working as they were handed out, beside new ones", async () => {
    const [old, recent] = [await post("# Old [[Recent]]"), await post("# Recent")];
    const { share: made } = await share(old.id);
    await server!.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE shares SET options = '{}' WHERE note_id = ${old.id}`,
      ),
    );
    const { share: linked } = await share(recent.id);
    const again = await share(old.id);
    expect(again.share).toMatchObject({ token: made.token, path: `/s/${made.token}` });

    const listed = (await call("GET", "/api/shares")).data as Share[];
    expect(listed.map((s) => s.path)).toEqual([`/s/${made.token}`, `/s#${linked.token}`]);
    expect(listed.map((s) => s.address)).toEqual([null, "private"]);
    // How a link is kept is the server's own business.
    expect(listed[0]).not.toHaveProperty("options");
    const { data } = await visit(again.share.path);
    expect((data as SharedNote).links.map((l) => l.path)).toEqual([linked.path]);
  });
});

describe("the address of a link", () => {
  const older = (id: string) =>
    server!.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE shares SET options = '{}' WHERE note_id = ${id}`,
      ),
    );
  /** The page a chat app is answered at a link's path. */
  const page = async (token: string) => {
    const res = await fetch(new URL(`/s/${token}`, server!.url));
    return { cache: res.headers.get("cache-control"), html: await res.text() };
  };

  test("is private unless asked, and standard keeps the link people hold", async () => {
    const { id } = await post("# Trip");
    const { share: made } = await share(id);
    expect(made.address).toBe("private");
    const { status, share: standard } = await share(id, { address: "standard" });
    expect([status, standard]).toEqual([
      200,
      { ...made, address: "standard", path: `/s/${made.token}`, url: standard.url },
    ]);
    expect(standard.url).toEndWith(standard.path);
    expect((await share(id)).share).toEqual(standard);
    expect((await share(id, { address: "standard" })).share).toEqual(standard);
    // Asked for twice, changed once, and without the secret.
    const log = (await call("GET", "/api/activity")).data as ActivityEntry[];
    const shared = log.filter((e) => e.action === "note.share");
    expect(shared.map((e) => e.detail)).toEqual([{ address: "standard" }, null]);
    expect(JSON.stringify(log)).not.toContain(made.token);
  });

  test("goes back to private only with a new secret, and nothing is shared by asking", async () => {
    const linked = await post("# Linked");
    const { id } = await post(`# Trip [[${linked.id}]]`);
    const { share: made } = await share(id, { address: "standard" });
    const refused = await call("POST", `/api/notes/${id}/share`, {
      address: "private",
      links: true,
    });
    expect([refused.status, refused.data.error]).toEqual([409, "shareExposed"]);
    expect((await call("GET", "/api/shares")).data).toEqual([made]);

    const renew = async (body?: unknown) =>
      (await call("POST", `/api/notes/${id}/share/renew`, body)).data as Share;
    // A leaked link's new one is of the kind its owner chose, unless they say otherwise.
    expect((await renew()).address).toBe("standard");
    const back = await renew({ address: "private" });
    expect([back.address, back.path]).toEqual(["private", `/s#${back.token}`]);
    expect((await renew({ address: "standard" })).address).toBe("standard");
    expect((await call("POST", `/api/notes/${id}/share/renew`, { address: 1 })).status).toBe(400);
    expect((await visit(made.path)).status).toBe(404);
  });

  test("of a link nobody chose one for: kept as it is, or renewed as private", async () => {
    const [kept, renewed] = [await post("# Kept"), await post("# Renewed")];
    const { share: made } = await share(kept.id);
    await share(renewed.id);
    await older(kept.id);
    await older(renewed.id);
    const { share: now } = await share(kept.id, { address: "standard" });
    expect([now.address, now.token]).toEqual(["standard", made.token]);
    const { data } = await call("POST", `/api/notes/${renewed.id}/share/renew`);
    expect((data as Share).address).toBe("private");
  });

  test("is the note's own: what its link brings in is private", async () => {
    const linked = await post("# Linked");
    const { id } = await post(`# Trip [[${linked.id}]]`);
    const made = await share(id, { address: "standard", links: true });
    expect([made.share.address, made.linked[0]?.address]).toEqual(["standard", "private"]);
  });

  test("is stored so that code that knows only `hash` reads it as the link in the path it is", async () => {
    const { id } = await post("# Trip");
    await share(id, { address: "standard" });
    const [row] = await server!.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql<{ options: string }>`SELECT options FROM shares`,
      ),
    );
    expect(JSON.parse(row!.options)).not.toHaveProperty("secret");
  });

  test("standard names the note to chat apps, as its page reads now, until revoked", async () => {
    const { id } = await post(
      "# Trip plan\n\n```pad-view\nquery: #secret\n```\n\n> ```pad-view\n> query: #secret\n> ```\n\nDay **1**: museum\n",
      ["hidden-tag"],
    );
    const { share: made } = await share(id, { address: "standard" });
    const { cache, html } = await page(made.token);
    expect(cache).toBe("no-store, no-transform");
    expect(html).toContain("<title>Trip plan</title>");
    expect(html).toContain('<meta property="og:title" content="Trip plan">');
    expect(html).toContain('<meta property="og:description" content="Day 1: museum">');
    for (const hidden of ["secret", "hidden-tag", id, made.token])
      expect(html).not.toContain(hidden);
    await call("DELETE", `/api/notes/${id}/share`);
    expect((await page(made.token)).html).not.toContain("Trip plan");
  });

  test("private or never chosen, the page names nothing, even asked for at the standard address", async () => {
    const { id } = await post("# Trip plan");
    const { share: made } = await share(id);
    const nothing = await page("x".repeat(43));
    expect(await page(made.token)).toEqual(nothing);
    await older(id);
    expect(await page(made.token)).toEqual(nothing);
    for (const bad of ["short", "%E0%A4%A", "a%2Fb"]) expect(await page(bad)).toEqual(nothing);
  });

  test("a title and a line written to break out of the page stay text", async () => {
    const title = `"><script>alert(1)</script> $' $& $\``;
    const { id } = (await call("POST", "/api/notes", { title, body: `${title}!` })).data as Note;
    const plain = await page("x".repeat(43));
    const { share: made } = await share(id, { address: "standard" });
    const { html } = await page(made.token);
    const said = "&quot;>&lt;script>alert(1)&lt;/script> $' $&amp; $`";
    expect(html).toContain(`<title>${said}</title>`);
    expect(html).toContain(`<meta property="og:title" content="${said}">`);
    const count = (text: string, tag: string) => text.split(tag).length;
    for (const tag of ["<script", "</head>", "<body", "</html>"])
      expect([tag, count(html, tag)]).toEqual([tag, count(plain.html, tag)]);
  });

  test("is the owner's to choose, not another account's or a visitor's", async () => {
    const { id } = await post("# Trip");
    await share(id);
    const asked = { address: "standard" };
    expect((await call("POST", `/api/notes/${id}/share`, asked, {})).status).toBe(401);
    expect(((await call("GET", "/api/shares")).data as Share[])[0]?.address).toBe("private");
  });
});

describe("renewing a link", () => {
  const renew = (id: string) => call("POST", `/api/notes/${id}/share/renew`);

  test("gives the note a new secret and ends the old one, leaving the others' links alone", async () => {
    const linked = await post("# Linked");
    const hub = await post(`# Hub\n[[${linked.id}]]`);
    const made = await share(hub.id, { links: true });
    const { status, data } = await renew(hub.id);
    expect([status, (data as Share).path]).toEqual([200, `/s#${(data as Share).token}`]);
    expect((data as Share).token).not.toBe(made.share.token);
    expect((await visit(made.share.path)).status).toBe(404);
    expect((await visit((data as Share).path)).data.title).toBe("Hub");
    expect((await visit(made.linked[0]!.path)).status).toBe(200);

    // One that came with another's link still ends with it.
    expect((await renew(linked.id)).data).toMatchObject({ via: hub.id });
    await call("DELETE", `/api/notes/${hub.id}/share`);
    expect((await call("GET", "/api/shares")).data).toEqual([]);
  });

  test("needs a link to renew, and the right to share", async () => {
    const { id } = await post("# Private");
    expect([(await renew(id)).status, (await renew(id)).data.error]).toEqual([
      404,
      "shareNotFound",
    ]);
    expect((await renew("nope-nope")).data.error).toBe("noteNotFound");
    expect((await call("POST", `/api/notes/${id}/share/renew`, undefined, {})).status).toBe(401);
  });

  test("is recorded without the secret", async () => {
    const { id } = await post("# Logged");
    const { share: made } = await share(id);
    const { data } = await renew(id);
    const log = (await call("GET", "/api/activity")).data;
    expect(log[0]).toMatchObject({ action: "note.share", target: id, detail: { renewed: true } });
    for (const token of [made.token, (data as Share).token])
      expect(JSON.stringify(log)).not.toContain(token);
  });
});

describe("share links", () => {
  test("one link per note, readable without the token, showing the note as it is now", async () => {
    const note = await post("# Trip plan\nDay 1: museum", ["private"]);
    const first = await share(note.id);
    expect(first.status).toBe(201);
    expect(first.share.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.share.path).toBe(`/s#${first.share.token}`);
    expect(first.share.url).toBe(new URL(first.share.path, server!.url).href);
    expect(first.share).toMatchObject({ note_id: note.id, title: "Trip plan", via: null });

    const again = await share(note.id);
    expect([again.status, again.share.token]).toEqual([200, first.share.token]);

    const seen = await visit(first.share.path);
    expect(seen.status).toBe(200);
    expect(seen.headers.get("cache-control")).toBe("no-store");
    // The note and nothing else: no id, tags, author, kind or history.
    expect(seen.data as SharedNote).toEqual({
      title: "Trip plan",
      body: "# Trip plan\nDay 1: museum",
      updated_at: note.updated_at,
      embeds: [],
      charts: [],
      stats: [],
      totals: [],
      progress: [],
      histories: [],
      files: [],
      links: [],
    });

    await call("PATCH", `/api/notes/${note.id}`, { body: "# Trip plan\nDay 1: park" });
    expect((await visit(first.share.path)).data.body).toBe("# Trip plan\nDay 1: park");
  });

  test("everything but reading a link needs the token", async () => {
    const note = await post("# Mine");
    const { share: s } = await share(note.id);
    for (const [method, path] of [
      ["GET", "/api/shares"],
      ["GET", `/api/notes/${note.id}/share`],
      ["POST", `/api/notes/${note.id}/share`],
      ["DELETE", `/api/notes/${note.id}/share`],
    ] as const) {
      const res = await call(method, path, undefined, {});
      expect([method, path, res.status, res.data.error]).toEqual([
        method,
        path,
        401,
        "unauthorized",
      ]);
    }
    expect((await visit(s.path)).status).toBe(200);
  });

  test("revoking a link, or deleting its note, ends it; sharing again makes a new one", async () => {
    const note = await post("# Draft");
    const { share: s } = await share(note.id);
    expect((await call("DELETE", `/api/notes/${note.id}/share`)).status).toBe(204);
    expect((await call("DELETE", `/api/notes/${note.id}/share`)).status).toBe(204);
    const gone = await visit(s.path);
    expect([gone.status, gone.data.error]).toEqual([404, "shareNotFound"]);

    const { share: renewed } = await share(note.id);
    expect(renewed.token).not.toBe(s.token);
    await call("DELETE", `/api/notes/${note.id}`);
    expect((await visit(renewed.path)).status).toBe(404);
    expect((await call("GET", "/api/shares")).data).toEqual([]);
  });

  test("an address that can't be a link, and a note that doesn't exist, are refused", async () => {
    for (const token of ["short", "a".repeat(43), "a".repeat(44)]) {
      const res = await visit(token);
      expect([token, res.status, res.data.error]).toEqual([token, 404, "shareNotFound"]);
    }
    expect((await share("missing-0001")).status).toBe(404);
    expect((await call("DELETE", "/api/notes/missing-0001/share")).status).toBe(404);
    for (const body of [{ embeds: "yes" }, { links: 1 }, [true]]) {
      const bad = await call("POST", `/api/notes/${(await post("# x")).id}/share`, body);
      expect([bad.status, bad.data.error]).toEqual([400, "invalidBody"]);
    }
  });

  test("the list names each shared note, in the order shared", async () => {
    const a = await post("# Alpha");
    const b = await post("# Beta");
    await share(b.id);
    await share(a.id);
    const res = await call("GET", "/api/shares");
    // A status and a body say what answered when it was not the list.
    expect({ status: res.status, list: Array.isArray(res.data) }, JSON.stringify(res.data)).toEqual(
      {
        status: 200,
        list: true,
      },
    );
    const list = res.data as Share[];
    expect(list.map((s) => [s.title, s.via])).toEqual([
      ["Beta", null],
      ["Alpha", null],
    ]);
  });

  test("a note's embedded views: left out unless shared too, and shared as a set in one call", async () => {
    const one = await post("# Recipe one", ["recipes"]);
    const two = await post("# Recipe two", ["recipes"]);
    const own = await post("# Recipe three", ["recipes"]);
    await post("# Not a recipe");
    await call("POST", "/api/views", { name: "Cooking", query: "#recipes" });
    const book = await post(
      "# Cookbook\n\n```pad-view\nquery: #recipes\n```\n\n- ```pad-view\n  view: cooking\n  limit: 2\n  ```",
    );
    const { share: ownShare } = await share(own.id);

    const preview = (await call("GET", `/api/notes/${book.id}/share`)).data as SharePreview;
    expect(preview.share).toBeNull();
    const byTitle = <T extends { title: string }>(a: T, b: T) => a.title.localeCompare(b.title);
    expect(preview.embedded.toSorted(byTitle).map((n) => [n.title, n.shared])).toEqual([
      ["Recipe one", false],
      ["Recipe three", true],
      ["Recipe two", false],
    ]);

    // Shared alone, a view shows only the notes shared already.
    const alone = await share(book.id);
    expect(alone.embedded).toEqual([]);
    const titles = async () =>
      ((await visit(alone.share.path)).data as SharedNote).embeds.map((e) =>
        e.notes.map((n) => n.title).toSorted(),
      );
    expect(await titles()).toEqual([["Recipe three"], ["Recipe three"]]);

    const set = await share(book.id, { embeds: true });
    expect(set.status).toBe(200);
    expect(set.embedded.toSorted(byTitle).map((s) => [s.title, s.via])).toEqual([
      ["Recipe one", book.id],
      ["Recipe three", null],
      ["Recipe two", book.id],
    ]);
    // The saved view shows its two latest: the third, then the second.
    expect(await titles()).toEqual([
      ["Recipe one", "Recipe three", "Recipe two"],
      ["Recipe three", "Recipe two"],
    ]);
    const linked = ((await visit(alone.share.path)).data as SharedNote).embeds[0]!.notes;
    for (const n of linked) expect((await visit(n.path)).status).toBe(200);

    // Revoking the set's note revokes what it brought in, not a note shared on its own.
    await call("DELETE", `/api/notes/${book.id}/share`);
    const left = (await call("GET", "/api/shares")).data as Share[];
    expect(left.map((s) => s.note_id)).toEqual([own.id]);
    expect((await visit(ownShare.path)).status).toBe(200);
    expect([one.id, two.id].every(Boolean)).toBe(true);
  });

  test("a shared note's embedded views follow the block's sort, else the view's, over every shared note", async () => {
    const make = async (title: string, due: string) => {
      const note = await post(`# ${title}`, ["tasks", `due:${due}`]);
      await share(note.id);
    };
    await make("Mid", "2026-06-01");
    await make("Late", "2026-12-01");
    await make("Early", "2026-01-01");
    await call("POST", "/api/views", {
      name: "By due",
      query: "#tasks",
      options: { sort: { by: "due", desc: true } },
    });
    const page = await post(
      [
        "```pad-view",
        "view: by due",
        "```",
        "```pad-view v2",
        'view = "by due"',
        'sort = "title"',
        "```",
        "```pad-view v2",
        'query = "#tasks"',
        "limit = 2",
        'sort = "due"',
        "```",
      ].join("\n"),
    );
    const { share: s } = await share(page.id);
    const { embeds } = (await visit(s.path)).data as SharedNote;
    expect(embeds.map((e) => e.notes.map((n) => n.title))).toEqual([
      ["Late", "Mid", "Early"],
      ["Early", "Late", "Mid"],
      ["Early", "Mid"],
    ]);
  });

  test("a shared note's embedded views carry their layout, options and what the layouts show", async () => {
    const task = await post("# Bake\n- [x] flour\n- [ ] oven", ["chores", "status:doing"]);
    await post("# Hidden chore", ["chores"]);
    const groupBy = { by: "prefix", prefix: "status:", columns: ["todo", "doing"] };
    await call("POST", "/api/views", {
      name: "Chores",
      query: "#chores",
      layout: "board",
      options: { groupBy, unknownToLayouts: true },
    });
    const board = await post(
      "# Home\n\n```pad-view\nview: chores\n```\n\n```pad-view\nquery: #chores\nlayout: table\n```",
    );
    const { share: own } = await share(task.id);
    const { share: s } = await share(board.id);

    const { embeds } = (await visit(s.path)).data as SharedNote;
    expect(embeds.map((e) => [e.layout, e.options])).toEqual([
      ["board", { groupBy }],
      ["table", {}],
    ]);
    // Only the shared note, with what a layout shows: no author, no id.
    expect(embeds[0]!.notes).toEqual([
      {
        path: own.path,
        title: "Bake",
        body: "# Bake\n- [x] flour\n- [ ] oven",
        // The board's columns come from its grouping; its search's tag stays out.
        tags: ["status:doing"],
        progress: { done: 1, total: 2 },
        updated_at: task.updated_at,
      },
    ]);
  });

  test("a note's links: followed only to shared notes, and shared as a set in one call", async () => {
    const packing = await post("# Packing list");
    const hotel = await post("# Hotel booking");
    await post("# Hotel booking\nthe older one is not what a title link names");
    const trip = await post(
      `# Lisbon\nCheck [[packing LIST]], [[Hotel booking|the hotel]], [[${hotel.id}]], [[Nowhere]] and \`[[Code]]\`.`,
    );
    const { share: own } = await share(packing.id);

    const preview = (await call("GET", `/api/notes/${trip.id}/share`)).data as SharePreview;
    const latestHotel = preview.linked.find(
      (n) => n.title === "Hotel booking" && n.id !== hotel.id,
    );
    const pairs = (a: unknown[], b: unknown[]) => String(a).localeCompare(String(b));
    expect(preview.linked.map((n) => [n.title, n.shared]).toSorted(pairs)).toEqual([
      ["Hotel booking", false],
      ["Hotel booking", false],
      ["Packing list", true],
    ]);

    // Shared alone, only the links naming a shared note lead anywhere; a visitor can't tell the
    // others (not shared, or no such note) apart.
    const alone = await share(trip.id);
    const links = async () => ((await visit(alone.share.path)).data as SharedNote).links;
    expect(await links()).toEqual([{ target: "packing LIST", path: own.path }]);

    const set = await share(trip.id, { links: true });
    expect(set.embedded).toEqual([]);
    expect(set.linked.map((s) => [s.note_id, s.via]).toSorted(pairs)).toEqual(
      [
        [packing.id, null],
        [hotel.id, trip.id],
        [latestHotel!.id, trip.id],
      ].toSorted(pairs),
    );
    const text = (a: string, b: string) => a.localeCompare(b);
    expect((await links()).map((l) => l.target).toSorted(text)).toEqual(
      ["Hotel booking", "packing LIST", hotel.id].toSorted(text),
    );

    const shared = async () =>
      ((await call("GET", "/api/shares")).data as Share[]).map((s) => s.note_id).toSorted(text);
    const along = () => call("DELETE", `/api/notes/${trip.id}/share/along`);
    expect((await along()).status).toBe(204);
    expect(await shared()).toEqual([packing.id, trip.id].toSorted(text));
    expect((await visit(alone.share.path)).status).toBe(200);
    expect((await along()).status).toBe(204);
    expect((await call("DELETE", "/api/notes/nope/share/along")).status).toBe(404);

    // Later on, they can be shared with it again.
    await share(trip.id, { links: true });
    expect(await shared()).toHaveLength(4);
    await call("DELETE", `/api/notes/${trip.id}/share`);
    expect(await shared()).toEqual([packing.id]);
  });

  test("a link by id to a note that isn't shared reads as its label: the visitor never gets its id", async () => {
    const hidden = await post("# Private");
    const open = await post("# Open");
    const page = await post(`See [[${hidden.id}|Private]] and [[${open.id}|Open]].`);
    const { share: own } = await share(open.id);
    const { share: mine } = await share(page.id);
    const seen = (await visit(mine.path)).data as SharedNote;
    expect(seen.body).toBe(`See Private and [[${open.id}|Open]].`);
    expect(seen.body).not.toContain(hidden.id);
    expect(seen.links).toEqual([{ target: open.id, path: own.path }]);
  });

  test("nor does a note an embedded view shows give away the id of one that isn't shared", async () => {
    const hidden = await post("# Private");
    const shown = await post(`# Shown\nSee [[${hidden.id}|Private]].`, ["pub"]);
    const host = await post("# Host\n```pad-view\nquery: #pub\n```");
    await share(shown.id);
    const { share: mine } = await share(host.id, { embeds: true });
    const seen = (await visit(mine.path)).data as SharedNote;
    expect(seen.embeds[0]!.notes.map((n) => n.body)).toEqual(["# Shown\nSee Private."]);
    expect(JSON.stringify(seen)).not.toContain(hidden.id);
  });

  test("links are on the configured public origin when there is one", async () => {
    server = await testServer({ token: TOKEN, publicUrl: "https://pad.example.com" });
    const { share: s } = await share((await post("# Public")).id);
    expect(s.url).toBe(`https://pad.example.com/s#${s.token}`);
  });

  test("the contract documents every share route and the new error", async () => {
    const doc = (await call("GET", "/openapi.json")).data;
    for (const path of ["/api/shares", "/api/notes/{id}/share", "/api/shared/note"])
      expect(Object.keys(doc.paths)).toContain(path);
    expect(Object.keys(doc.paths)).not.toContain("/api/shared/{token}");
    expect(doc.paths["/api/shared/note"].get.security).toEqual([{}]);
    expect(doc.components.schemas.Error.properties.error.enum).toContain("shareNotFound");
    expect(doc.components.schemas.SharedNote.required).toContain("links");
    const body = doc.paths["/api/notes/{id}/share"].post.requestBody.content["application/json"];
    expect(Object.keys(body.schema.properties)).toEqual(["embeds", "links", "address"]);
  });
});

test("an embedded view's relative dates are read in the visitor's time zone", async () => {
  setSystemTime(new Date("2026-12-13T01:00:00Z"));
  const due = await post("# Due", ["due:2026-12-12"]);
  await share(due.id);
  const note = await post("# Board\n\n```pad-view\nquery: #due<today\n```");
  const { share: s } = await share(note.id);
  const shown = async (query: string) =>
    ((await visit(`${s.path}${query}`)).data as SharedNote).embeds[0]!.notes.length;
  expect(await shown("")).toBe(1);
  expect(await shown("?tz=America%2FSao_Paulo")).toBe(0);
  // A visitor can't correct the zone their browser names, so one the server lacks reads as UTC.
  expect(await shown("?tz=Nowhere")).toBe(1);
});

test("shared pages show only shared notes through pad-view v2, pad-stat and pad-row", async () => {
  const pubTodo = await post("# Public todo", ["launch", "status:todo"]);
  await post("# Private todo", ["launch", "status:todo"]);
  const pubDoing = await post("# Public doing", ["launch", "status:doing"]);
  await post("# Private doing", ["launch", "status:doing"]);

  const hub = await post(
    [
      "# Launch hub",
      "",
      "```pad-row",
      "[[items]]",
      'type = "pad-stat"',
      'label = "Open"',
      'query = "#launch #status:todo"',
      "",
      "[[items]]",
      'type = "pad-stat"',
      'label = "Doing"',
      'query = "#launch #status:doing"',
      "",
      "[[items]]",
      'type = "pad-view"',
      'query = "#launch #status:doing"',
      'layout = "list"',
      "```",
      "",
      "```pad-view v2",
      'query = "#launch #status:todo"',
      'layout = "grid"',
      "```",
    ].join("\n"),
  );

  await share(pubTodo.id);
  const { share: hubShare } = await share(hub.id);

  // Only pubTodo is shared so far: pad-stat counts 1 todo and 0 doing; pad-view shows only pubTodo.
  const first = (await visit(hubShare.path)).data as SharedNote;
  expect(first.stats).toEqual([
    { ref: 0, label: "Open", count: 1 },
    { ref: 1, label: "Doing", count: 0 },
  ]);
  expect(first.embeds.map((e) => e.notes.map((n) => n.title))).toEqual([[], ["Public todo"]]);

  // Sharing pubDoing too makes it appear in both the nested pad-stat and the nested pad-view.
  await share(pubDoing.id);
  const second = (await visit(hubShare.path)).data as SharedNote;
  expect(second.stats).toEqual([
    { ref: 0, label: "Open", count: 1 },
    { ref: 1, label: "Doing", count: 1 },
  ]);
  expect(second.embeds.map((e) => e.notes.map((n) => n.title))).toEqual([
    ["Public doing"],
    ["Public todo"],
  ]);

  // Share preview finds views inside pad-row and pad-view v2 blocks.
  const preview = (await call("GET", `/api/notes/${hub.id}/share`)).data as SharePreview;
  expect(preview.embedded.map((n) => n.title).toSorted()).toEqual([
    "Private doing",
    "Private todo",
    "Public doing",
    "Public todo",
  ]);
});

test("totals on a shared page count shared notes only, in the block's own zone", async () => {
  const shared = await post("# Rent", [
    "bill",
    "category:home",
    "amount:brl-1000",
    "date:2026-12-31",
  ]);
  await post("# Secret", ["bill", "category:home", "amount:brl-9999", "date:2026-12-31"]);
  await post("# Limit", ["budget", "category:home", "limit:brl1500"]);
  const limit = (await call("GET", "/api/notes?q=%23budget")).data[0] as Note;

  const page = await post(
    [
      "# Budget",
      "",
      "```pad-total",
      'query = "#bill"',
      'total = "Spent = abs(sum(amount))"',
      'group = "category:"',
      "```",
      "",
      "```pad-total",
      'label = "Left"',
      'query = "#bill"',
      'total = "Left = total(\\"#budget\\", sum(limit), match: \\"category\\") + sum(amount)"',
      'group = "category:"',
      "```",
      "",
      "```pad-view v2",
      'query = "#bill"',
      'layout = "table"',
      'totals = ["Bills = count()"]',
      "```",
    ].join("\n"),
  );
  await share(shared.id);
  await share(limit.id);
  const { share: link } = await share(page.id);

  const seen = (await visit(link.path)).data as SharedNote;
  const amounts = (key: number) => JSON.stringify(seen.totals?.[key]?.answer);
  // The unshared bill never reaches a figure: 1000.00, not 10999.00.
  expect(amounts(0)).toContain('"amount":"1000.00"');
  expect(amounts(0)).not.toContain("10999");
  // Budget (shared) less actuals (shared only): 1500 - 1000.
  expect(seen.totals?.[1]?.answer?.groups[0]?.totals[0]?.value).toEqual({
    type: "money",
    amounts: [{ currency: "brl", amount: "500.00" }],
  });
  expect(seen.embeds[0]?.totals?.totals[0]?.value).toEqual({ type: "number", number: 1 });
});

test("a shared view computes its formulas from the block as written, and shows values only", async () => {
  const shown = await post("# Dinner", ["bill", "amount:usd10"]);
  const hidden = await post("# Secret", ["bill", "amount:usd999"]);
  const page = await post(
    [
      "# Budget",
      "",
      "```pad-input",
      'name = "usd_brl"',
      'kind = "number"',
      'value = "5"',
      "```",
      "",
      "```pad-view v2",
      'query = "#bill"',
      'layout = "table"',
      'properties = ["amount", "amount_brl"]',
      'formulas = ["amount_brl = money(\\"brl\\", number(amount) * usd_brl)"]',
      'totals = ["All = sum(amount_brl)"]',
      "```",
    ].join("\n"),
  );
  await share(shown.id);
  const { share: link } = await share(page.id);
  const visited = await visit(link.path);
  const seen = visited.data as SharedNote;
  expect(seen.embeds[0]?.notes[0]?.computed?.["amount_brl"]).toEqual({
    type: "money",
    amounts: [{ currency: "brl", amount: "50.00" }],
  });
  // Only the shared note reaches the total; the unshared one (usd 999) does not.
  expect(seen.embeds[0]?.totals?.totals[0]?.value).toEqual({
    type: "money",
    amounts: [{ currency: "brl", amount: "50.00" }],
  });
  // A visitor learns the values, not the owner's formulas, inputs or the hidden note.
  const text = JSON.stringify(visited.data);
  expect(text).not.toContain("usd_brl");
  expect(text).not.toContain("number(amount)");
  expect(text).not.toContain(hidden.id);
});

test("a shared note's pad-input feeds its views and totals, and its highlight formulas are computed", async () => {
  const bill = await post("# Dinner", ["bill", "amount:usd10"]);
  const page = await post(
    [
      "# Budget",
      "",
      "```pad-input",
      'name = "usd_brl"',
      'kind = "number"',
      'value = "5"',
      "```",
      "",
      "```pad-view v2",
      'query = "#bill"',
      'layout = "table"',
      'properties = ["amount_brl"]',
      'formulas = ["amount_brl = number(amount) * usd_brl"]',
      "[[highlight]]",
      'when = "= amount_brl > 40"',
      'on = "amount_brl"',
      'tone = "danger"',
      'label = "Over"',
      "```",
      "",
      "```pad-total",
      'query = "#bill"',
      'total = "In BRL = usd_brl * 2"',
      "```",
    ].join("\n"),
  );
  await share(bill.id);
  const { share: link } = await share(page.id);
  const visited = await visit(link.path);
  const seen = visited.data as SharedNote;
  const note = seen.embeds[0]?.notes[0];
  expect(note?.computed?.["amount_brl"]).toEqual({ type: "number", number: 50 });
  expect(note?.computed?.["_hl0"]).toEqual({ type: "text", text: "true" });
  expect(seen.totals?.[0]?.answer?.totals[0]?.value).toEqual({ type: "number", number: 10 });
  // The pad-input block is never sent: the visitor sees what it computes.
  expect(JSON.stringify(visited.data)).not.toContain("usd_brl");
});

test("a block's tz decides the day for a visitor and the owner alike", async () => {
  // 02:00 UTC on the 1st is still the 31st in São Paulo.
  setSystemTime(new Date("2026-12-01T02:00:00Z"));
  const bill = await post("# Late", ["bill", "date:2026-11-30", "amount:brl-10"]);
  const page = await post(
    [
      "```pad-total",
      'query = "#bill #date:this-month"',
      'total = "n = count()"',
      'tz = "America/Sao_Paulo"',
      "```",
    ].join("\n"),
  );
  await share(bill.id);
  const { share: link } = await share(page.id);
  for (const zone of ["", "?tz=UTC", "?tz=Asia%2FTokyo"]) {
    const seen = (await visit(link.path + zone)).data as SharedNote;
    expect(seen.totals?.[0]?.answer?.totals[0]?.value).toEqual({ type: "number", number: 1 });
  }
});

test("a goal on a shared page counts shared notes only, current value and formula target alike", async () => {
  const deposit = await post("# Deposit", ["savings", "amount:brl300"]);
  await post("# Private deposit", ["savings", "amount:brl9000"]);
  const goal = await post("# Goal", ["target", "amount:brl1200"]);
  const page = await post(
    [
      "```pad-progress",
      'label = "Fund"',
      'query = "#savings"',
      'current = "Saved = sum(amount)"',
      'target = "total(\\"#target\\", sum(amount))"',
      "```",
      "",
      "```pad-progress",
      'label = "Literal"',
      'query = "#savings"',
      'current = "Saved = sum(amount)"',
      'target = "brl 600"',
      'unit = "saved"',
      "```",
    ].join("\n"),
  );
  await share(deposit.id);
  await share(goal.id);
  const { share: link } = await share(page.id);
  const visited = await visit(link.path);
  const seen = visited.data as SharedNote;
  const [fund, literal] = seen.progress ?? [];
  expect(fund?.label).toBe("Fund");
  expect(fund).not.toHaveProperty("unit");
  expect(literal?.unit).toBe("saved");
  expect(fund?.answer?.totals.map((t) => t.value)).toEqual([
    { type: "money", amounts: [{ currency: "brl", amount: "300.00" }] },
    { type: "money", amounts: [{ currency: "brl", amount: "1200.00" }] },
    { type: "number", number: 25 },
  ]);
  expect(literal?.answer?.totals[2]?.value).toEqual({ type: "number", number: 50 });
  // The owner's search and formulas never reach the visitor.
  expect(JSON.stringify(visited.data)).not.toContain("9000");
  expect(JSON.stringify(visited.data)).not.toContain("#savings");
});

describe("pad-history on a shared page", () => {
  const block = (...lines: string[]) =>
    ["```pad-history", 'property = "rent"', ...lines, "```"].join("\n");
  const as = (author: string) => ({ ...auth, "x-pad-author": author });

  /** A note whose rent was 1111 (by the schedule) and then 2222. */
  async function flat(title: string) {
    const note = (
      await call("POST", "/api/notes", { title, tags: ["rent:brl1111"] }, as("schedule"))
    ).data as Note;
    await call(
      "PATCH",
      `/api/notes/${note.id}`,
      { tags: ["rent:brl2222", "secret:x"] },
      as("landlord"),
    );
    return note;
  }

  const read = async (body: string) => {
    const page = await post(`# Page\n\n${body}`);
    const { share: link } = await share(page.id);
    return (await visit(link.path)).data as SharedNote;
  };

  test("a shared note's values, dated, with no author or revision", async () => {
    const note = await flat("Flat");
    await share(note.id);
    for (const from of ["Flat", "flat", note.id]) {
      const seen = await read(block(`from = "${from}"`));
      expect(seen.body).toContain("history 0");
      expect(seen.histories).toEqual([
        {
          ref: 0,
          label: "Rent",
          rows: [
            { value: "brl2222", delta: "brl1111.00", date: expect.any(String) },
            { value: "brl1111", delta: null, date: expect.any(String) },
          ],
        },
      ]);
      expect(JSON.stringify(seen)).not.toMatch(/schedule|landlord|secret|pad-history/);
    }
  });

  test("the shared note holding the block shows its own", async () => {
    const note = await post(block(), ["rent:brl500"]);
    const { share: link } = await share(note.id);
    const seen = (await visit(link.path)).data as SharedNote;
    expect(seen.histories?.[0]?.rows).toEqual([
      { value: "brl500", delta: null, date: expect.any(String) },
    ]);
  });

  test("a delta from a row that isn't sent is left out", async () => {
    await share((await flat("Flat")).id);
    const seen = await read(block('from = "Flat"', "limit = 1"));
    expect(seen.histories?.[0]?.rows).toEqual([
      { value: "brl2222", delta: null, date: expect.any(String) },
    ]);
    expect(JSON.stringify(seen)).not.toContain("1111");
  });

  test("an unshared, missing, deleted or ambiguous note reads alike, showing nothing", async () => {
    await flat("Private");
    const gone = await flat("Gone");
    await share(gone.id);
    await call("DELETE", `/api/notes/${gone.id}`);
    await share((await flat("Twin")).id);
    await flat("Twin");
    for (const from of ["Private", "Nowhere", "Gone", "Twin"]) {
      const seen = await read(block(`from = "${from}"`, 'label = "Rent"'));
      expect(seen.histories).toEqual([{ ref: 0, label: "Rent", rows: null }]);
      expect(JSON.stringify(seen)).not.toMatch(/1111|2222/);
    }
  });

  test("answers inside a pad-row too", async () => {
    const note = await flat("Flat");
    await share(note.id);
    const seen = await read(
      '```pad-row\n[[items]]\ntype = "pad-history"\nproperty = "rent"\nfrom = "Flat"\n```',
    );
    expect(seen.body).toContain("row 0");
    expect(seen.histories?.[0]?.rows).toHaveLength(2);
  });
});

describe("what a visitor never learns of the owner's searches and tags", () => {
  test("unshared newer notes don't crowd shared older ones out of a view's limit", async () => {
    const old: Note[] = [];
    for (const n of [1, 2]) old.push(await post(`# Shared ${n}`, ["ledger"]));
    for (const n of [1, 2, 3]) await post(`# Unshared ${n}`, ["ledger"]);
    for (const note of old) await share(note.id);
    const host = await post("```pad-view\nquery: #ledger\nlimit: 2\n```");
    const { share: s } = await share(host.id);
    const { embeds } = (await visit(s.path)).data as SharedNote;
    expect(embeds[0]!.notes.map((n) => n.title).toSorted()).toEqual(["Shared 1", "Shared 2"]);
  });

  test("a shared host that matches its own search doesn't take a place from the limit", async () => {
    const other = await post("# Other", ["pages"]);
    await share(other.id);
    const host = await post("# Host\n\n```pad-view\nquery: #pages\nlimit: 1\n```", ["pages"]);
    const { share: s } = await share(host.id);
    const { embeds } = (await visit(s.path)).data as SharedNote;
    expect(embeds[0]!.notes.map((n) => n.title)).toEqual(["Other"]);
  });

  test("an embedded note keeps only the tags its view displays", async () => {
    const note = await post("# Rent", [
      "internal-audit",
      "account:main",
      "due:2026-01-05",
      "amount:brl-10",
      "status:todo",
    ]);
    await share(note.id);
    const host = await post(
      [
        "```pad-view v2",
        'query = "#internal-audit"',
        'layout = "table"',
        'properties = ["due"]',
        "```",
        "",
        "```pad-view v2",
        'query = "#internal-audit"',
        'layout = "board"',
        "```",
        "",
        "```pad-view v2",
        'query = "#internal-audit"',
        'layout = "list"',
        "```",
      ].join("\n"),
    );
    const { share: s } = await share(host.id);
    const { embeds } = (await visit(s.path)).data as SharedNote;
    expect(embeds.map((e) => e.notes[0]!.tags)).toEqual([["due:2026-01-05"], ["status:todo"], []]);
  });

  test("no component block's text reaches the visitor, whatever holds it", async () => {
    const shown = await post("# Shown", ["secret-tag"]);
    await share(shown.id);
    const inner = ["```pad-stat", 'label = "Open"', 'query = "#secret-tag"', "```"].join("\n");
    const host = await post(
      [
        "# Home",
        "```pad-view",
        "query: #secret-tag",
        "```",
        "- item",
        "  ```pad-total",
        'query = "#secret-tag"',
        'total = "Sum = sum(secret-amount)"',
        "  ```",
        "> ```pad-view v2",
        '> query = "#secret-tag"',
        "> ```",
        "```pad-form",
        'query = "#secret-tag"',
        "```",
        "```pad-view v2",
        "query = broken #secret-tag",
        "```",
        "```pad-row",
        "[[items]]",
        'type = "pad-stat"',
        'label = "Row"',
        'query = "#secret-tag"',
        "```",
        "~~~pad-view",
        "query: #secret-tag",
        "~~~",
        "A closing paragraph, then a stat:",
        inner,
      ].join("\n"),
    );
    const { share: s } = await share(host.id);
    const seen = (await visit(s.path)).data as SharedNote;
    expect(JSON.stringify(seen)).not.toContain("secret-tag");
    expect(JSON.stringify(seen)).not.toContain("secret-amount");
    expect(seen.body.match(/```pad-shared/g)).toHaveLength(8);
    expect(seen.body).toContain("# Home");
  });

  test("nor one that only the page's own reading of the note finds, or that it leaves out", async () => {
    const block = ["```pad-stat", 'label = "Open"', 'query = "#secret-tag"', "```"];
    const by = (indent: string) => block.map((line) => indent + line).join("\n");
    const open = "1. ~~~\n   code\n\n";
    const first = `[^1]: ${block.join("\n    ")}`;
    const bodies = [
      `text[^1]\n\n${first}`,
      `text\n\n${first}`,
      `text[^1]\n\n[^1]: one\n${first}`,
      `text[^1]\n\n${first.replaceAll("\n", "\r\n")}`,
      `\uFEFF${first}\n\ntext[^1]`,
      `${open}text[^1]\n\n[^1]: note\n${by("    ")}`,
      `${open}text[^1]\n\n[^1]: note\n${by("\t")}`,
      `${open}text[^1]\n\n[^1]: - item\n    [^2]: x\n${by("        ")}`,
      `${open}text[^1]\n\n[^1]: ---\n${by("    ")}\n    ---`,
      `${open}- [ ] ~~~\n${by("  ")}`,
      `---\n1. ~~~\n${by("")}\n---\nhello`,
      '> ```pad-stat\n> label = "Open"\n\n> query = "#secret-tag"\n> ```',
      '```pad-stat\nlabel = "Open"\n    ```\nquery = "#secret-tag"\n```',
      '````pad-stat\nlabel = "Open"\n    ```\nquery = "#secret-tag"\n````\n\n```pad-stat\nlabel = "Open"\n    ```\nquery = "#secret-tag"\n```',
      'text\n\n[^1]: note\n    ```pad-stat `x`\n    query = "#secret-tag"\n    ```',
    ];
    for (const body of bodies) {
      const { share: s } = await share((await post(body)).id);
      const seen = (await visit(s.path)).data as SharedNote;
      expect(JSON.stringify(seen)).not.toContain("secret-tag");
    }
  });

  test("a block left open in an item doesn't take the rest of the note with it", async () => {
    const { share: s } = await share(
      (await post('before\n\n- ```pad-stat\n  label = "Open"\n- b')).id,
    );
    expect(((await visit(s.path)).data as SharedNote).body).toContain("before");
  });

  test("a block removed from where the page shows nothing leaves the rest of the note", async () => {
    const block = '```pad-stat\nlabel = "Open"\nquery = "#secret-tag"\n```';
    const bodies = [
      `---\n\n${block}\n\n---\n\nhello`,
      `hello\n\n[^1]: note\n${block.replace(/^/gm, "    ")}\n\nbye`,
      `hello[^1]\n\n[^1]: one\n[^1]: two\n${block.replace(/^/gm, "    ")}\n\nend`,
      `hello\n\n${block.replace('"\nquery', '"\rquery')}\n\nend`,
      `hello\r\n\r\n${block.replaceAll("\n", "\r\n")}\r\n\r\nend`,
      `hello\n\n| a |\n| - |\n| b | \`\`\`pad-stat\`\`\` |`,
    ];
    for (const body of bodies) {
      const { share: s } = await share((await post(body)).id);
      const seen = ((await visit(s.path)).data as SharedNote).body;
      expect(seen).toContain("hello");
      expect(seen).not.toContain("secret-tag");
    }
  });

  test("checking a long note doesn't hold the server up, whatever its lines are made of", () => {
    const block = '```pad-stat\nlabel = "Open"\n```\n';
    for (const part of ["[^\u2028", "\u2028", " \u2029", "[^a]:", "1", "\r", "> ", "``` "]) {
      const start = performance.now();
      withoutComponents(block + part.repeat(60_000));
      expect(performance.now() - start).toBeLessThan(2000);
    }
  });

  test("the owner is told when a visitor gets none of the text, before sharing and after", async () => {
    const block = '```pad-stat\nlabel = "Open"\nquery = "#secret-tag"\n```';
    const bodies = {
      "": false,
      hello: false,
      [block]: false,
      [`hello\n\n${block}`]: false,
      [`${block.replace(/```$/, "    ```")}\n\nhello`]: true,
      [`hello\n\n[^1]: ${block.replaceAll("\n", "\n    ")}`]: true,
    };
    for (const [body, hidden] of Object.entries(bodies)) {
      const res = await call("POST", "/api/notes", { title: "Told", body });
      const { id } = res.data as Note;
      const preview = (await call("GET", `/api/notes/${id}/share`)).data as SharePreview;
      const made = await share(id);
      const seen = (await visit(made.share.path)).data as SharedNote;
      const told = (shared: boolean) => (hidden ? [{ id, title: "Told", shared }] : []);
      expect([body, preview.text_hidden]).toEqual([body, told(false)]);
      expect([body, made.text_hidden]).toEqual([body, told(true)]);
      expect([body, body !== "" && seen.body === ""]).toEqual([body, hidden]);
    }
  });

  test("and of the notes shared with it, only once they are asked for", async () => {
    const unsafe = '```pad-stat\nquery = "#a"\n    ```\n\nhello';
    const linked = await post(`# Linked\n\n${unsafe}`);
    const shown = await post(`# Shown\n\n${unsafe}`, ["shown"]);
    const view = "```pad-view\nquery: #shown\n```";
    const host = await post(`# Host\n\nSee [[${linked.id}]] and [[${shown.id}]]\n\n${view}`);
    const names = (answer: { text_hidden: { title: string }[] }) =>
      answer.text_hidden.map(({ title }) => title).toSorted();
    const preview = (await call("GET", `/api/notes/${host.id}/share`)).data as SharePreview;
    expect(names(preview)).toEqual(["Linked", "Shown"]);
    expect(names(await share(host.id))).toEqual([]);
    expect(names(await share(host.id, { embeds: true }))).toEqual(["Shown"]);
    expect(names(await share(host.id, { embeds: true, links: true }))).toEqual(["Linked", "Shown"]);
  });

  test("and of a shared note that a visitor's view has room for and the owner's hasn't", async () => {
    const old = await post('# Old\n\n```pad-stat\nquery = "#a"\n    ```\n\nhello', ["v"]);
    await share(old.id);
    await post("# Newer", ["v"]);
    const host = await post("# Host\n\n```pad-view\nquery: #v\nlimit: 1\n```");
    const told = [{ id: old.id, title: "Old", shared: true }];
    const preview = (await call("GET", `/api/notes/${host.id}/share`)).data as SharePreview;
    expect([preview.embedded.map((n) => n.title), preview.text_hidden]).toEqual([["Newer"], told]);
    expect((await share(host.id)).text_hidden).toEqual(told);
  });

  test("a note isn't shared when what a visitor would see of it can't be worked out", async () => {
    const old = await post("# Old", ["v"]);
    await share(old.id);
    await post("# Newer", ["v"]);
    const host = await post("# Host\n\n```pad-view\nquery: #v\nlimit: 1\n```");
    await server!.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE notes SET tags = '["v", 1]' WHERE id = ${old.id}`,
      ),
    );
    expect((await call("POST", `/api/notes/${host.id}/share`)).status).toBe(500);
    const shares = (await call("GET", "/api/shares")).data as Share[];
    expect(shares.map((s) => s.note_id)).toEqual([old.id]);
  });

  test("a note with more footnotes than can be checked is given up when it has a block", async () => {
    const notes = Array.from({ length: 5001 }, (_, i) => `[^${i}]: a`).join("\n");
    const block = '```pad-stat\nlabel = "Open"\nquery = "#secret-tag"\n```';
    const body = async (text: string) =>
      ((await visit((await share((await post(text)).id)).share.path)).data as SharedNote).body;
    expect(await body(`${block}\n\n${notes}`)).toBe("");
    expect(await body(`hello\n\n${notes}`)).toContain("hello");
  });

  test("a block whose first line has a carriage return alone in it is still removed", async () => {
    const body = 'hello\n\n```pad-stat\rlabel = "Open"\rquery = "#secret-tag"\n```';
    const { share: s } = await share((await post(body)).id);
    const { status, data } = await visit(s.path);
    expect(status).toBe(200);
    expect(JSON.stringify(data)).not.toContain("secret-tag");
  });

  test("nor is one left that is empty, or an example that the page doesn't show", async () => {
    const example = '````md\n```pad-stat\nquery = "#secret-tag"\n```\n````';
    for (const body of ["- ~~~\ntext\n```pad-stat", `---\n${example}\n---\nhello`]) {
      const { share: s } = await share((await post(body)).id);
      expect(((await visit(s.path)).data as SharedNote).body).not.toContain("pad-stat");
    }
  });

  test("a footnote and an example of a block in code are shown as written", async () => {
    const example = '```pad-stat\nquery = "#x"\n```';
    const bodies = [
      "text[^1]\n\n[^1]: a note",
      `text[^1]\n\n[^1]: note\n    \`\`\`\`md\n${example.replace(/^/gm, "    ")}\n    \`\`\`\``,
      `# Guide\n\n\`\`\`\`md\n${example}\n\`\`\`\`\n\nend`,
      `\`\`\`\`md\ntext[^1]\n\n[^1]: note\n${example.replace(/^/gm, "    ")}\n\`\`\`\`\n\nend`,
      `- item\n\n  \`\`\`\`md\n${example.replace(/^/gm, "  ")}\n  \`\`\`\``,
      "Write ```pad-stat``` for a number.",
      `- [ ] step\n\n      \`\`\`\`md\n${example.replace(/^/gm, "      ")}\n      \`\`\`\``,
      "```pad-stat.toml\nquery = 1\n```",
    ];
    for (const body of bodies) {
      const { share: s } = await share((await post(body)).id);
      expect(((await visit(s.path)).data as SharedNote).body).toBe(body);
    }
  });

  test("a block indented with a tab is shown as the owner sees it, and its search stays out", async () => {
    const block = '\t```pad-stat\n\tlabel = "Open"\n\tquery = "#private-tag"\n\t```';
    const note = await post(`- item\n\n${block}`);
    const { data } = await visit((await share(note.id)).share.path);
    expect(data.stats).toHaveLength(1);
    expect(data.body).toContain("\t```pad-shared");
    expect(JSON.stringify(data)).not.toContain("private-tag");
  });

  test("a view indented with a tab offers its notes to share, as one with spaces does", async () => {
    const shown = await post("# Shown", ["board"]);
    const block = '\t```pad-view v2\n\tquery = "#board"\n\t```';
    for (const body of [`- item\n\n${block}`, `- item\n\n${block.replaceAll("\t", "    ")}`]) {
      const host = await post(body);
      const { data } = await call("GET", `/api/notes/${host.id}/share`);
      expect(JSON.stringify(data)).toContain(shown.id);
    }
  });

  test("a block that only counting a tab as columns finds is not given away", async () => {
    // Counted, the tab puts the second fence beside the inner item, which ends the first.
    const body = '- a\n\t- ~~~\n\t```pad-stat\n\tquery = "#private-tag"\n\t```';
    const { data } = await visit((await share((await post(body)).id)).share.path);
    expect(data.body).toBe("");
    expect(JSON.stringify(data)).not.toContain("private-tag");
  });

  test("a note an embedded view lists comes without its component blocks", async () => {
    const dashboard = await post("# Dash\n\n```pad-view\nquery: #hidden-query\n```\ntext", [
      "board",
    ]);
    await share(dashboard.id);
    const host = await post("```pad-view\nquery: #board\n```");
    const { share: s } = await share(host.id);
    const seen = (await visit(s.path)).data as SharedNote;
    expect(seen.embeds[0]!.notes[0]!.body).not.toContain("hidden-query");
    expect(seen.embeds[0]!.notes[0]!.body).toContain("text");
  });
});

describe("pad-chart on a shared page", () => {
  test("an indented line with no name still keeps its formula", async () => {
    await share((await post("# Indented", ["indented", "category:a", "amount:brl1"])).id);
    const page = await post(
      '```pad-chart\nquery = "#indented"\ntotal = "  sum(amount)"\ngroup = "category:"\n```' +
        '\n\n```pad-view v2\nquery = "#indented"\ntotals = ["  sum(amount)"]\n```',
    );
    const { share: link } = await share(page.id);
    expect(JSON.stringify((await visit(link.path)).data)).not.toContain("sum(");
  });

  const block = (...lines: string[]) => ["```pad-chart", ...lines, "```"].join("\n");
  const read = async (body: string) => {
    const page = await post(`# Page\n\n${body}`);
    const { share: link } = await share(page.id);
    return (await visit(link.path)).data as SharedNote;
  };

  test("totals count shared notes only, and the search stays out", async () => {
    await share((await post("# Food", ["chart-spent", "category:food", "amount:brl10"])).id);
    await post("# Hidden", ["chart-spent", "category:secretly", "amount:brl99"]);
    const seen = await read(
      block('query = "#chart-spent"', 'total = "Spent = sum(amount)"', 'group = "category:"'),
    );
    expect(seen.body).toContain("chart 0");
    expect(seen.charts).toEqual([
      {
        ref: 0,
        kind: "bar",
        label: "Spent",
        answer: {
          by: "prefix",
          totals: [],
          groups: [
            {
              key: "food",
              totals: [
                {
                  name: "Spent",
                  value: { type: "money", amounts: [{ currency: "brl", amount: "10.00" }] },
                },
              ],
            },
          ],
        },
      },
    ]);
    expect(JSON.stringify(seen)).not.toMatch(/chart-spent|secretly|99\.00|sum\(/);
  });

  test("a total with no name of its own goes out without its formula", async () => {
    await share((await post("# Food", ["unnamed-spent", "category:food", "amount:brl10"])).id);
    const lines = ['query = "#unnamed-spent"', 'total = "sum(amount)"', 'group = "category:"'];
    const seen = await read(
      [
        block(...lines),
        ["```pad-total", ...lines, "```"].join("\n"),
        '```pad-view\nquery = "#unnamed-spent"\ntotals = ["sum(amount)"]\n```',
      ].join("\n\n"),
    );
    expect(seen.embeds).toMatchObject([{ totals: { totals: [{ name: "" }] } }]);
    expect(seen.charts).toMatchObject([
      { label: null, answer: { groups: [{ key: "food", totals: [{ name: "" }] }] } },
    ]);
    expect(seen.totals).toMatchObject([{ answer: { totals: [{ name: "" }] } }]);
    expect(JSON.stringify(seen)).not.toMatch(/sum\(/);
  });

  test("a history shows only a shared note's dated values, never authors", async () => {
    const flat = (
      await call(
        "POST",
        "/api/notes",
        { title: "Chart flat", tags: ["rent:brl700"] },
        { ...auth, "x-pad-author": "landlord" },
      )
    ).data as Note;
    const closed = await read(block('property = "rent"', 'from = "Chart flat"'));
    expect(closed.charts).toEqual([{ ref: 0, kind: "line", label: null, rows: null }]);
    expect(JSON.stringify(closed)).not.toContain("700.00");

    await share(flat.id);
    const open = await read(block('property = "rent"', 'from = "Chart flat"'));
    expect(open.charts).toEqual([
      {
        ref: 0,
        kind: "line",
        label: "Rent",
        rows: [{ value: "brl700", date: expect.any(String) }],
      },
    ]);
    expect(JSON.stringify(open)).not.toMatch(/landlord|Chart flat/);
  });

  test("a chart in a row is placed by its ref", async () => {
    const seen = await read('```pad-row\n[[items]]\ntype = "pad-chart"\nproperty = "rent"\n```');
    expect(seen.body).toContain("row 0");
    expect(seen.charts).toHaveLength(1);
  });
});
