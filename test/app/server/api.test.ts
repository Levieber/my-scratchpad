import { afterEach, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { COMPONENT_DOCS, type ComponentPreview } from "@/modules/blocks/domain/components";
import { DIALECT, DIALECT_VERSION } from "@/modules/blocks/domain/markdown";
import { docsPages } from "@/modules/docs/server/manual/pages";
import { DEFAULT_GROUP_BY, LAYOUT_KEYS } from "@/modules/views/domain/layouts";
import type { Note } from "@/shared/domain/domain";

let server: TestServer | undefined;

// A real server on a random port: the route table only exists inside Bun.serve.
async function boot(token?: string) {
  server = await testServer({ token });
  return server;
}

afterEach(async () => {
  await server?.stop();
  server = undefined;
});

async function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const s = server ?? (await boot());
  const init: RequestInit = { method, headers: { ...headers } };
  if (typeof body === "string") init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { ...headers, "content-type": "application/json" };
  }
  const res = await fetch(new URL(path, s.url), init);
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, headers: res.headers, data };
}

describe("notes API", () => {
  test("create, get, list", async () => {
    const { status, data } = await call("POST", "/api/notes", {
      body: "# Groceries\nmilk",
      tags: ["Home", "home"],
    });
    expect(status).toBe(201);
    const note = data as Note;
    expect(note.title).toBe("Groceries");
    expect(note.tags).toEqual(["home"]);
    expect(note.author).toBe("human");

    expect((await call("GET", `/api/notes/${note.id}`)).data.body).toBe("# Groceries\nmilk");
    expect((await call("GET", "/api/notes")).data).toHaveLength(1);
  });

  test("counts what a search finds, whatever the page size, and nothing in the trash", async () => {
    const page = (await call("POST", "/api/notes", { body: "# Garden", tags: ["home"] })).data;
    await call("POST", "/api/notes", { body: "tomatoes", tags: ["home"], parent_id: page.id });
    await call(
      "POST",
      "/api/notes",
      { body: "tax", tags: ["reference"] },
      { "x-pad-author": "claude" },
    );
    const gone = (await call("POST", "/api/notes", { body: "old", tags: ["home"] })).data;
    await call("DELETE", `/api/notes/${gone.id}`);
    const count = async (q: string) => (await call("GET", `/api/notes/count${q}`)).data;
    expect(await count("")).toEqual({ count: 3 });
    expect(await count("?q=%23home")).toEqual({ count: 2 });
    expect(await count("?tag=home&limit=1")).toEqual({ count: 2 });
    expect(await count("?q=kind%3Areference")).toEqual({ count: 1 });
    expect(await count("?author=agent")).toEqual({ count: 1 });
    expect(await count("?q=-%23home")).toEqual({ count: 1 });
    expect(await count(`?q=in%3A${page.id}`)).toEqual({ count: 1 });
    expect(await count("?q=in%3AGarden")).toEqual({ count: 1 });
    expect(await count("?q=in%3ANowhere")).toEqual({ count: 0 });
    expect(await count("?parent=none")).toEqual({ count: 2 });
    expect(await count("?q=tomat")).toEqual({ count: 1 });
  });

  test("pages=true finds the pages only: notes with a note under them that isn't in the trash", async () => {
    const page = (await call("POST", "/api/notes", { body: "# Garden" })).data;
    await call("POST", "/api/notes", { body: "tomatoes", parent_id: page.id });
    await call("POST", "/api/notes", { body: "# Loose" });
    const emptied = (await call("POST", "/api/notes", { body: "# Emptied" })).data;
    const gone = (await call("POST", "/api/notes", { body: "old", parent_id: emptied.id })).data;
    await call("DELETE", `/api/notes/${gone.id}`);
    const titles = async (q: string) =>
      (await call("GET", `/api/notes${q}`)).data.map((n: { title: string }) => n.title);
    expect(await titles("?pages=true")).toEqual(["Garden"]);
    expect(await titles("?pages=true&parent=none")).toEqual(["Garden"]);
    expect(await titles("?pages=true&q=tomat")).toEqual([]);
    expect((await titles("?pages=false")).length).toBe(4);
    expect((await call("GET", "/api/notes/count?pages=true")).data).toEqual({ count: 1 });
    const bad = await call("GET", "/api/notes?pages=yes");
    expect([bad.status, bad.data.error]).toEqual([400, "invalidParam"]);
  });

  test("text/plain body and author attribution", async () => {
    const { data } = await call("POST", "/api/notes", "quick thought", {
      "x-pad-author": "claude-code",
    });
    expect(data.body).toBe("quick thought");
    expect(data.author).toBe("claude-code");
  });

  test("full-text search with prefix match and tag filters", async () => {
    await call("POST", "/api/notes", { body: "rotate the database credentials", tags: ["ops"] });
    await call("POST", "/api/notes", { body: "buy coffee" });
    expect((await call("GET", "/api/notes?q=datab")).data).toHaveLength(1);
    expect((await call("GET", `/api/notes?q=${encodeURIComponent('"weird (syntax')}`)).status).toBe(
      200,
    );
    expect((await call("GET", "/api/notes?tag=ops")).data[0].body).toContain("database");
    expect((await call("GET", "/api/tags")).data).toEqual([{ tag: "ops", count: 1 }]);
  });

  test("notes report checkbox progress, kept current on every write", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "- [x] a\n- [ ] b" });
    expect(n.progress).toEqual({ done: 1, total: 2 });
    const patched = (await call("PATCH", `/api/notes/${n.id}`, { body: "- [x] a\n- [x] b" })).data;
    expect(patched.progress).toEqual({ done: 2, total: 2 });
    const appended = (await call("POST", `/api/notes/${n.id}/append`, "- [ ] c")).data;
    expect(appended.progress).toEqual({ done: 2, total: 3 });
    expect((await call("GET", "/api/notes")).data[0].progress).toEqual({ done: 2, total: 3 });
  });

  // A reference is a note tagged `reference`: no request sets a kind, and no answer names one.
  test("a note has no kind, and one sent is ignored like any field that isn't one", async () => {
    const sent = { body: "rules", tags: ["seo"], kind: "reference" };
    const { status, data: n } = await call("POST", "/api/notes", sent);
    expect([status, n.tags, "kind" in n]).toEqual([201, ["seo"], false]);
    await call("PATCH", `/api/notes/${n.id}`, { tags: ["reference"] });
    const patched = await call("PATCH", `/api/notes/${n.id}`, { kind: "note" });
    expect([patched.status, patched.data.tags]).toEqual([200, ["reference"]]);
    const listed = await call("GET", "/api/notes?kind=note");
    expect(listed.data.map((l: Note) => [l.id, "kind" in l])).toEqual([[n.id, false]]);
  });

  test("filters by the reference tag, by several tags, and by operators in q", async () => {
    const note = (body: string, tags: string[]) => call("POST", "/api/notes", { body, tags });
    await note("Launch checklist: domain, analytics", ["checklist", "launch", "reference"]);
    await note("SEO checklist: sitemap", ["checklist", "seo", "reference"]);
    await note("Tasks: launch the portfolio", ["tasks", "launch"]);
    const titles = async (qs: string) =>
      ((await call("GET", `/api/notes?${qs}`)).data as Note[]).map((n) => n.title).toSorted();
    const refs = ["Launch checklist: domain, analytics", "SEO checklist: sitemap"];

    expect(await titles("tag=reference")).toEqual(refs);
    expect(await titles("tag=checklist&tag=launch")).toEqual([
      "Launch checklist: domain, analytics",
    ]);
    expect(await titles(`q=${encodeURIComponent("#launch portfolio")}`)).toEqual([
      "Tasks: launch the portfolio",
    ]);
    // What was written with `kind` before still finds the same notes, as the tag.
    expect(await titles("q=kind%3Areference")).toEqual(refs);
    expect(await titles("q=kind%3Anote")).toEqual(["Tasks: launch the portfolio"]);
    expect(await titles(`q=${encodeURIComponent("kind:reference #launch")}`)).toEqual([
      "Launch checklist: domain, analytics",
    ]);
    expect(await titles(`q=${encodeURIComponent("-kind:reference")}`)).toEqual([
      "Tasks: launch the portfolio",
    ]);
    // A kind that never was is dropped from the search, as a half-typed operator is.
    expect(await titles(`q=${encodeURIComponent("kind:refer")}`)).toHaveLength(3);
  });

  test("filters by who created the note: human, any agent, or one by name", async () => {
    const note = (body: string, author?: string) =>
      call("POST", "/api/notes", { body }, author ? { "x-pad-author": author } : {});
    await note("mine");
    await note("from claude", "claude-code");
    await note("from another agent", "Other-Bot");
    const bodies = async (qs: string) =>
      ((await call("GET", `/api/notes?${qs}`)).data as Note[]).map((n) => n.body).toSorted();

    expect(await bodies("author=human")).toEqual(["mine"]);
    expect(await bodies("author=agent")).toEqual(["from another agent", "from claude"]);
    expect(await bodies("author=claude-code")).toEqual(["from claude"]);
    expect(await bodies(`q=${encodeURIComponent("author:other-bot")}`)).toEqual([
      "from another agent",
    ]);
    expect(await bodies(`q=${encodeURIComponent("author:agent claude")}`)).toEqual(["from claude"]);
  });

  test("search operators: in: finds notes under a page at any depth, by id or title", async () => {
    const post = async (body: unknown) => (await call("POST", "/api/notes", body)).data as Note;
    const home = await post({ body: "# Home" });
    const room = await post({ body: "# Kitchen", parent_id: home.id });
    await post({ body: "# Paint the wall", parent_id: room.id });
    const shelf = await post({ body: "# Shelf", parent_id: room.id });
    await post({ body: "# Screws", parent_id: shelf.id });
    await post({ body: "# Elsewhere" });
    const titles = async (q: string) =>
      ((await call("GET", `/api/notes?q=${encodeURIComponent(q)}`)).data as Note[])
        .map((n) => n.title)
        .toSorted();

    expect(await titles(`in:${home.id}`)).toEqual(["Kitchen", "Paint the wall", "Screws", "Shelf"]);
    expect(await titles(`in:${room.id} paint`)).toEqual(["Paint the wall"]);
    expect(await titles("in:home")).toEqual(["Kitchen", "Paint the wall", "Screws", "Shelf"]);
    expect(await titles("in:nothing-like-this")).toEqual([]);

    // By title, the latest updated note with it wins, as a link with that title would open.
    const other = await post({ body: "# Kitchen" });
    await post({ body: "# Toaster", parent_id: other.id });
    expect(await titles('in:"kitchen"')).toEqual(["Toaster"]);
    // By id it's exact.
    expect(await titles(`in:${room.id}`)).toEqual(["Paint the wall", "Screws", "Shelf"]);

    // A page in the trash breaks the tree, as it does for parent_id...
    await call("DELETE", `/api/notes/${shelf.id}`);
    expect(await titles(`in:${room.id}`)).toEqual(["Paint the wall"]);
    // ...except for an export that includes the trash.
    const res = await call(
      "GET",
      `/api/export?q=${encodeURIComponent(`in:${room.id}`)}&deleted=true`,
    );
    expect((res.data.notes as Note[]).map((n) => n.title).toSorted()).toEqual([
      "Paint the wall",
      "Screws",
      "Shelf",
    ]);
  });

  test("search operators: tag prefixes, either tag, and exclusions", async () => {
    const note = (body: string, tags: string[], author?: string) =>
      call("POST", "/api/notes", { body, tags }, author ? { "x-pad-author": author } : {});
    await note("Renew insurance", ["status:todo", "home"]);
    await note("Email testers", ["status:doing", "launch"], "claude-code");
    await note("Daily log", ["log", "launch"]);
    await note("Launch checklist", ["launch", "checklist", "reference"]);
    await note("Status page", ["statuspage"]);
    const titles = async (q: string) =>
      ((await call("GET", `/api/notes?q=${encodeURIComponent(q)}`)).data as Note[])
        .map((n) => n.title)
        .toSorted();

    expect(await titles("#status:*")).toEqual(["Email testers", "Renew insurance"]);
    expect(await titles("#home|#log")).toEqual(["Daily log", "Renew insurance"]);
    expect(await titles("#launch -#log")).toEqual(["Email testers", "Launch checklist"]);
    expect(await titles("#launch -kind:reference")).toEqual(["Daily log", "Email testers"]);
    expect(await titles("#launch -author:human")).toEqual(["Email testers"]);
    expect(await titles("#launch -author:agent")).toEqual(["Daily log", "Launch checklist"]);
    expect(await titles("#launch -author:claude-code -#log")).toEqual(["Launch checklist"]);
    expect(await titles("-#status:* -#launch")).toEqual(["Status page"]);
    expect(await titles("#status:*|#checklist -#home")).toEqual([
      "Email testers",
      "Launch checklist",
    ]);
  });

  test("pages: notes under notes, listed by parent, counted, moved, and left at the top by a delete", async () => {
    const post = async (body: unknown) => (await call("POST", "/api/notes", body)).data as Note;
    const project = await post({ body: "# Project" });
    const spec = await post({ body: "# Spec", parent_id: project.id });
    const detail = await post({ body: "# Detail", parent_id: spec.id });
    await post({ body: "# Elsewhere" });

    expect(spec.parent_id).toBe(project.id);
    expect((await call("GET", `/api/notes/${project.id}`)).data.subpages).toBe(1);
    const titles = async (query: string) =>
      ((await call("GET", `/api/notes?${query}`)).data as Note[]).map((n) => n.title).toSorted();
    expect(await titles(`parent=${project.id}`)).toEqual(["Spec"]);
    expect(await titles("parent=none")).toEqual(["Elsewhere", "Project"]);

    // A move changes the note's version, but not its history: that is content.
    const before = (await call("GET", `/api/notes/${detail.id}/revisions`)).data.length;
    const moved = await call("PATCH", `/api/notes/${detail.id}`, { parent_id: project.id });
    expect(moved.data).toMatchObject({ parent_id: project.id });
    expect(moved.data.updated_at > detail.updated_at).toBe(true);
    expect((await call("GET", `/api/notes/${detail.id}/revisions`)).data).toHaveLength(before);
    expect(await titles(`parent=${project.id}`)).toEqual(["Detail", "Spec"]);

    await call("DELETE", `/api/notes/${project.id}`);
    expect((await call("GET", `/api/notes/${spec.id}`)).data.parent_id).toBeNull();
    expect(await titles("parent=none")).toEqual(["Detail", "Elsewhere", "Spec"]);
  });

  test("pages: a parent must exist, and can't be the note or a page under it", async () => {
    const post = async (body: unknown) => (await call("POST", "/api/notes", body)).data as Note;
    const top = await post({ body: "top" });
    const under = await post({ body: "under", parent_id: top.id });
    const cases: [string, string, unknown, number, string][] = [
      ["POST", "/api/notes", { body: "x", parent_id: "missing-0001" }, 400, "invalidParent"],
      ["PATCH", `/api/notes/${top.id}`, { parent_id: top.id }, 400, "invalidParent"],
      ["PATCH", `/api/notes/${top.id}`, { parent_id: under.id }, 400, "invalidParent"],
      ["PATCH", `/api/notes/${top.id}`, { parent_id: 5 }, 400, "invalidBody"],
      ["GET", "/api/notes?parent=x", undefined, 400, "invalidParam"],
    ];
    for (const [method, path, body, status, code] of cases) {
      const res = await call(method, path, body);
      expect([method, path, res.status, res.data.error]).toEqual([method, path, status, code]);
    }
    expect(
      (await call("PATCH", `/api/notes/${under.id}`, { parent_id: null })).data.parent_id,
    ).toBeNull();

    const doc = (await call("GET", "/openapi.json")).data;
    expect(Object.keys(doc.components.schemas.Note.properties)).toEqual(
      expect.arrayContaining(["parent_id", "subpages"]),
    );
    expect(doc.paths["/api/notes"].get.parameters.map((p: { name: string }) => p.name)).toContain(
      "parent",
    );
    expect(doc.components.schemas.Error.properties.error.enum).toContain("invalidParent");
  });

  test("backlinks: by id or title, outside code, and a title names the latest note with it", async () => {
    const post = async (body: string) => (await call("POST", "/api/notes", { body })).data as Note;
    const plan = await post("# Launch plan");
    const byTitle = await post("# Kickoff\nSee [[launch PLAN]].");
    const byId = await post(`# Review\nAgainst [[${plan.id}|the plan]].`);
    await post("# Example\n`[[Launch plan]]` is how you link.\n```\n[[Launch plan]]\n```");
    await post("# Itself\n[[Itself]]");

    const names = async (id: string) =>
      ((await call("GET", `/api/notes/${id}/backlinks`)).data as Note[]).map((n) => n.title);
    expect(await names(plan.id)).toEqual(["Review", "Kickoff"]);
    expect(byTitle.id).toBeTruthy();
    expect(byId.id).toBeTruthy();

    // A newer note with the same title is what [[Launch plan]] names now; the id still links.
    await post("# Launch plan\nthe second one");
    expect(await names(plan.id)).toEqual(["Review"]);
    expect((await call("GET", "/api/notes/missing-0001/backlinks")).status).toBe(404);
    expect(Object.keys((await call("GET", "/openapi.json")).data.paths)).toContain(
      "/api/notes/{id}/backlinks",
    );
  });

  test("backlinks name a title by the same case rules as the PWA, accents included", async () => {
    const post = async (body: string) => (await call("POST", "/api/notes", { body })).data as Note;
    const older = await post("# Ção");
    const newer = await post("# ção");
    await post("# Reader\nSee [[ÇÃO]].");
    const names = async (id: string) =>
      ((await call("GET", `/api/notes/${id}/backlinks`)).data as Note[]).map((n) => n.title);
    // One title, whatever its case: it names the later note, and only that one.
    expect(await names(older.id)).toEqual([]);
    expect(await names(newer.id)).toEqual(["Reader"]);
  });

  test("a note's links: each with the note it names, as backlinks read it, or null", async () => {
    const post = async (body: string) => (await call("POST", "/api/notes", { body })).data as Note;
    const plan = await post("# Launch plan");
    const gone = await post("# Old idea");
    await call("DELETE", `/api/notes/${gone.id}`);
    const source = await post(
      [
        "# Kickoff",
        "See [[launch PLAN]], [[Someday]] and [[Old idea]].",
        `Against [[${plan.id}|the plan]]; \`[[In code]]\` is an example.`,
        "```",
        "[[Fenced]]",
        "```",
      ].join("\n"),
    );
    const links = async (id: string) => (await call("GET", `/api/notes/${id}/links`)).data;
    const named = { id: plan.id, title: "Launch plan" };
    expect(await links(source.id)).toEqual([
      { target: "launch PLAN", text: "launch PLAN", note: named },
      { target: "Someday", text: "Someday", note: null },
      { target: "Old idea", text: "Old idea", note: null },
      { target: plan.id, text: "the plan", note: named },
    ]);

    // A newer note with the title is what the link names now, as it is for backlinks.
    const newer = await post("# Launch plan\nthe second one");
    const someday = await post("# Someday");
    const [first, second] = await links(source.id);
    expect(first.note).toEqual({ id: newer.id, title: "Launch plan" });
    expect(second.note).toEqual({ id: someday.id, title: "Someday" });

    expect(await links(plan.id)).toEqual([]);
    expect((await call("GET", "/api/notes/missing-0001/links")).status).toBe(404);

    // Polled while the note is open, as backlinks are: 304 until something is written.
    for (const path of [`/api/notes/${source.id}/links`, `/api/notes/${plan.id}/backlinks`]) {
      const etag = (await call("GET", path)).headers.get("etag")!;
      expect((await call("GET", path, undefined, { "if-none-match": etag })).status).toBe(304);
      await post("# Garden plan");
      expect((await call("GET", path, undefined, { "if-none-match": etag })).status).toBe(200);
    }
    const doc = (await call("GET", "/openapi.json")).data;
    expect(doc.paths["/api/notes/{id}/links"].get.operationId).toBe("listLinks");
  });

  test("a note read in parts: its outline without the text, then a section, lines or a piece of one", async () => {
    const body = "# Trip\nintro\n## Bags\nsocks\n## Bags\nhats";
    const { id, updated_at } = (await call("POST", "/api/notes", { body, tags: ["trip"] })).data;
    const outline = await call("GET", `/api/notes/${id}/outline`);
    expect(outline.data).toMatchObject({ id, title: "Trip", tags: ["trip"], updated_at, lines: 6 });
    expect(outline.data).not.toHaveProperty("body");
    expect(outline.data.sections.map((s: { name: string }) => s.name)).toEqual([
      "Trip",
      "Bags (1)",
      "Bags (2)",
    ]);

    const part = async (asked: Record<string, string>) =>
      call("GET", `/api/notes/${id}/part?${new URLSearchParams(asked)}`);
    expect((await part({ section: "Bags (2)" })).data).toEqual({
      id,
      title: "Trip",
      updated_at,
      section: "Bags (2)",
      from_line: 5,
      to_line: 6,
      note_lines: 6,
      part: "## Bags\nhats",
    });
    expect((await part({ lines: "2-3", max_chars: "7" })).data).toMatchObject({
      part: "intro\n",
      left_out: { chars: 7, from_char: 7 },
    });
    expect((await part({ lines: "2-3", from_char: "7" })).data.part).toBe("## Bags");
    expect((await part({})).data.part).toBe(body);

    for (const [asked, status, error] of [
      [{ section: "Bags" }, 404, "sectionNotFound"],
      [{ section: "Shoes" }, 404, "sectionNotFound"],
      // Read as no name, it would answer the whole note.
      [{ section: " " }, 400, "invalidParam"],
      [{ lines: "" }, 400, "invalidParam"],
      [{ lines: "9" }, 400, "invalidParam"],
      [{ section: "Trip", lines: "1" }, 400, "invalidParam"],
      [{ from_char: "0" }, 400, "invalidParam"],
      [{ max_chars: "x" }, 400, "invalidParam"],
    ] as const) {
      const refused = await part(asked);
      expect([asked, refused.status, refused.data.error]).toEqual([asked, status, error]);
    }
    await call("DELETE", `/api/notes/${id}`);
    for (const path of ["outline", "part"])
      expect((await call("GET", `/api/notes/${id}/${path}`)).data.error).toBe("noteNotFound");
  });

  test("renaming a note's links rewrites live notes, records revisions by author, and skips shared titles", async () => {
    const post = async (body: string, title?: string) =>
      (await call("POST", "/api/notes", title ? { title, body } : { body })).data as Note;
    const target = await post("# Old plan\ndetails");
    const linker = await post(
      [
        "# Hub",
        "Read [[Old plan]], [[old PLAN|the plan]] and [[Other]].",
        `By id: [[${target.id}]].`,
        "Code: `[[Old plan]]`.",
        "```",
        "[[Old plan]]",
        "```",
      ].join("\n"),
    );
    const idOnly = await post(`# By ID\nOnly [[${target.id}|id link]].`);
    const trashedLinker = await post("# Trashed linker\nSee [[Old plan]].");
    await call("DELETE", `/api/notes/${trashedLinker.id}`);
    // A trashed note with the old title does not keep links from being updated.
    const trashedSameTitle = await post("# Old plan\nold copy");
    await call("DELETE", `/api/notes/${trashedSameTitle.id}`);

    const renamed = (
      await call(
        "PATCH",
        `/api/notes/${target.id}`,
        { title: "New plan" },
        { "x-pad-author": "editor" },
      )
    ).data as Note;

    // Preview reports the exact note that will be updated.
    const preview = await call(
      "GET",
      `/api/notes/${target.id}/links/rename?from=${encodeURIComponent("Old plan")}`,
    );
    expect(preview.status).toBe(200);
    expect((preview.data as Note[]).map((n) => n.id)).toEqual([linker.id]);

    // Stale If-Match is refused with 412 without changing anything.
    const stale = await call(
      "POST",
      `/api/notes/${target.id}/links/rename`,
      { from: "Old plan" },
      { "if-match": target.updated_at },
    );
    expect(stale.status).toBe(412);

    // Rename links as "editor": only live notes with [[Old plan]] change, each getting its own revision.
    const res = await call(
      "POST",
      `/api/notes/${target.id}/links/rename`,
      { from: "Old plan" },
      { "x-pad-author": "editor", "if-match": renamed.updated_at },
    );
    expect(res.status).toBe(200);
    expect((res.data as Note[]).map((n) => n.id)).toEqual([linker.id]);
    expect((res.data as Note[])[0]!.body).toBe(
      [
        "# Hub",
        "Read [[New plan]], [[New plan|the plan]] and [[Other]].",
        `By id: [[${target.id}]].`,
        "Code: `[[Old plan]]`.",
        "```",
        "[[Old plan]]",
        "```",
      ].join("\n"),
    );

    // Linker got a new revision (not folded) attributed to "editor", restorable to before the rewrite.
    const revs = (await call("GET", `/api/notes/${linker.id}/revisions`)).data as {
      id: number;
      author: string;
    }[];
    expect(revs).toHaveLength(2);
    expect(revs[0]!.author).toBe("editor");
    const beforeRev = (await call("GET", `/api/notes/${linker.id}/revisions/${revs[1]!.id}`))
      .data as { body: string };
    expect(beforeRev.body).toContain("[[Old plan]]");

    // idOnly and trashedLinker were untouched.
    expect((await call("GET", `/api/notes/${idOnly.id}`)).data.body).toBe(idOnly.body);

    // Decision: if another live note still has the old title, rewrite nothing.
    const first = await post("# Shared title\nfirst");
    const second = await post("# Shared title\nsecond");
    const pointing = await post("# Pointing\nSee [[Shared title]].");
    await call("PATCH", `/api/notes/${second.id}`, { title: "Renamed shared" });
    expect(
      (
        await call(
          "GET",
          `/api/notes/${second.id}/links/rename?from=${encodeURIComponent("Shared title")}`,
        )
      ).data,
    ).toEqual([]);
    const skipped = await call("POST", `/api/notes/${second.id}/links/rename`, {
      from: "Shared title",
    });
    expect([skipped.status, skipped.data]).toEqual([200, []]);
    expect((await call("GET", `/api/notes/${pointing.id}`)).data.body).toBe(pointing.body);
    expect(first.title).toBe("Shared title");

    // Validation & HTTP errors.
    expect(
      (await call("POST", `/api/notes/${target.id}/links/rename`, { from: "  " })).status,
    ).toBe(400);
    expect((await call("POST", `/api/notes/missing-0001/links/rename`, { from: "x" })).status).toBe(
      404,
    );
    expect((await call("GET", `/api/notes/${target.id}/links/rename`)).status).toBe(400);
    expect((await call("GET", `/api/notes/missing-0001/links/rename?from=x`)).status).toBe(404);
    const badType = await fetch(new URL(`/api/notes/${target.id}/links/rename`, server!.url), {
      method: "POST",
      headers: { "content-type": "application/xml" },
      body: "<from/>",
    });
    expect(badType.status).toBe(415);

    const doc2 = (await call("GET", "/openapi.json")).data;
    expect(doc2.paths["/api/notes/{id}/links/rename"].post.operationId).toBe("renameLinks");
    expect(doc2.paths["/api/notes/{id}/links/rename"].get.operationId).toBe("previewLinkRename");
  });

  test("saved views: create, list by name, delete", async () => {
    const made = await call("POST", "/api/views", {
      name: " Agent logs ",
      query: "author:agent #log",
    });
    expect(made.status).toBe(201);
    expect(made.data).toMatchObject({ name: "Agent logs", query: "author:agent #log" });
    await call("POST", "/api/views", { name: "Checklists", query: "kind:reference" });

    expect(
      ((await call("GET", "/api/views")).data as { name: string }[]).map((v) => v.name),
    ).toEqual(["Agent logs", "Checklists"]);
    const cases: [string, string, unknown, number, string][] = [
      ["POST", "/api/views", { name: "agent LOGS", query: "x" }, 409, "viewExists"],
      ["POST", "/api/views", { name: "", query: "x" }, 400, "invalidBody"],
      ["POST", "/api/views", { name: "x" }, 400, "invalidBody"],
      ["POST", "/api/views", "{nope", 400, "invalidJson"],
      ["DELETE", "/api/views/nope", undefined, 404, "viewNotFound"],
    ];
    for (const [method, path, body, status, code] of cases) {
      const json: Record<string, string> =
        typeof body === "string" ? { "content-type": "application/json" } : {};
      const res = await call(method, path, body, json);
      expect([method, path, res.status, res.data.error]).toEqual([method, path, status, code]);
    }
    expect((await call("DELETE", `/api/views/${made.data.id}`)).status).toBe(204);
    expect((await call("GET", "/api/views")).data).toHaveLength(1);
  });

  test("a view saved without a layout leaves it to the device", async () => {
    const made = await call("POST", "/api/views", { name: "Todo", query: "#todo" });
    expect(made.data).toMatchObject({ layout: null, options: {} });
  });

  test("a view's sort is a column, a property or its magnitude, in any layout", async () => {
    for (const layout of ["list", "grid", "board", "sections", "pages", "table"]) {
      for (const by of ["updated", "due", "abs(amount)"]) {
        const made = await call("POST", "/api/views", {
          name: `${layout} by ${by}`,
          query: "#x",
          layout,
          options: { sort: { by, desc: true } },
        });
        expect([layout, by, made.status]).toEqual([layout, by, 201]);
        expect(made.data.options).toEqual({ sort: { by, desc: true } });
      }
    }
    const view = (await call("POST", "/api/views", { name: "v", query: "#x" })).data;
    for (const by of ["", "-due", "a:b", "abs()", "abs(a:b)"]) {
      const res = await call("PATCH", `/api/views/${view.id}`, { options: { sort: { by } } });
      expect([by, res.status, res.data.error]).toEqual([by, 400, "invalidViewOptions"]);
    }
  });

  test("views keep options this server doesn't know, through creates and edits", async () => {
    const made = await call("POST", "/api/views", {
      name: "Work",
      query: "#work",
      layout: "table",
      options: { sort: { by: "updated", desc: true, nulls: "last" }, swimlanes: "status:" },
    });
    expect(made.status).toBe(201);
    const path = `/api/views/${made.data.id}`;

    // An older client changes only the name: nothing else is sent, so nothing else changes.
    const renamed = await call("PATCH", path, { name: "Work items" });
    expect(renamed.data).toMatchObject({
      name: "Work items",
      query: "#work",
      layout: "table",
      options: { sort: { by: "updated", desc: true, nulls: "last" }, swimlanes: "status:" },
    });

    // Options merge (RFC 7396): sort.by changes, desc goes, what this server doesn't know stays.
    const sorted = await call("PATCH", path, {
      layout: "grid",
      options: { sort: { by: "title", desc: null }, extra: 1 },
    });
    expect(sorted.data).toMatchObject({
      layout: "grid",
      options: { sort: { by: "title", nulls: "last" }, swimlanes: "status:", extra: 1 },
    });
    const listed = (await call("GET", "/api/views")).data as { id: string }[];
    expect(sorted.data).toEqual({ ...listed.find((v) => v.id === made.data.id), problems: [] });

    const cleared = await call("PATCH", path, { layout: null, options: { extra: null } });
    expect(cleared.data.layout).toBeNull();
    expect(cleared.data.options).not.toHaveProperty("extra");
  });

  test("a board's view can hide the column for notes in none of its columns", async () => {
    const groupBy = { by: "prefix", prefix: "status:", columns: ["todo"], hideNone: true };
    const made = await call("POST", "/api/views", {
      name: "Hidden none",
      query: "#x",
      layout: "board",
      options: { groupBy },
    });
    expect([made.status, made.data.options]).toEqual([201, { groupBy }]);
    const shown = await call("PATCH", `/api/views/${made.data.id}`, {
      options: { groupBy: { hideNone: null } },
    });
    expect(shown.data.options.groupBy).toEqual({
      by: "prefix",
      prefix: "status:",
      columns: ["todo"],
    });
  });

  test("a view keeps the properties it shows and its highlight rules, and refuses a malformed list", async () => {
    const rule = { when: "date<today", tone: "danger", label: "late" };
    const made = await call("POST", "/api/views", {
      name: "Ledger",
      query: "#x",
      layout: "table",
      options: { properties: ["date", "amount"], highlight: [rule] },
    });
    expect([made.status, made.data.options]).toEqual([
      201,
      { properties: ["date", "amount"], highlight: [rule] },
    ]);
    const changed = await call("PATCH", `/api/views/${made.data.id}`, {
      options: { properties: ["amount"], highlight: null },
    });
    expect(changed.data.options).toEqual({ properties: ["amount"] });
    const bad = await call("PATCH", `/api/views/${made.data.id}`, {
      options: { properties: "amount" },
    });
    expect(bad.status).toBe(400);
  });

  test("a table view keeps the fixed columns it chose, and refuses one no table has", async () => {
    const made = await call("POST", "/api/views", {
      name: "Slim ledger",
      query: "#x",
      layout: "table",
      options: { tableColumns: ["title", "updated"] },
    });
    expect([made.status, made.data.options]).toEqual([201, { tableColumns: ["title", "updated"] }]);
    const bad = await call("PATCH", `/api/views/${made.data.id}`, {
      options: { tableColumns: ["kind"] },
    });
    expect(bad.status).toBe(400);
  });

  test("a groupBy naming its by replaces the view's, for any caller; one without merges", async () => {
    const made = await call("POST", "/api/views", {
      name: "Regrouped",
      query: "#x",
      options: {
        groupBy: { by: "prefix", prefix: "status:", columns: ["todo"], hideNone: true },
        sort: { by: "title", desc: true },
      },
    });
    const path = `/api/views/${made.data.id}`;
    const tags = await call("PATCH", path, { options: { groupBy: { by: "tags", tags: ["a"] } } });
    expect(tags.data.options).toEqual({
      groupBy: { by: "tags", tags: ["a"] },
      sort: { by: "title", desc: true },
    });
    const hidden = await call("PATCH", path, { options: { groupBy: { hideNone: true } } });
    expect(hidden.data.options.groupBy).toEqual({ by: "tags", tags: ["a"], hideNone: true });
    const listed = (await call("GET", "/api/views")).data as { id: string }[];
    expect(hidden.data).toEqual({ ...listed.find((v) => v.id === made.data.id), problems: [] });
  });

  test("a Sections or board view keeps each group's limit and latest, and rows by Space", async () => {
    const made = await call("POST", "/api/views", {
      name: "Tasks",
      query: "#status:*",
      layout: "sections",
      options: { groups: { doing: { limit: 2 }, done: { latest: 10 } }, rowsBy: "space" },
    });
    expect([made.status, made.data.layout]).toEqual([201, "sections"]);
    // Merged group by group: a limit taken off, another group's added, the rest as it was.
    const edited = await call("PATCH", `/api/views/${made.data.id}`, {
      layout: "board",
      options: { groups: { doing: { limit: null, latest: 3 }, todo: { limit: 5 } }, rowsBy: null },
    });
    expect([edited.status, edited.data.layout, edited.data.options]).toEqual([
      200,
      "board",
      { groups: { doing: { latest: 3 }, done: { latest: 10 }, todo: { limit: 5 } } },
    ]);
  });

  test("a hideNone sent to a view that groups by nothing hides the default board's column", async () => {
    const made = await call("POST", "/api/views", { name: "Ungrouped", query: "#x" });
    const hidden = await call("PATCH", `/api/views/${made.data.id}`, {
      options: { groupBy: { hideNone: true } },
    });
    expect([hidden.status, hidden.data.options.groupBy]).toEqual([
      200,
      { ...DEFAULT_GROUP_BY, hideNone: true },
    ]);
  });

  test("copies a view: the same search, layout and options, under a free name or the one given", async () => {
    const options = { groupBy: { by: "prefix", prefix: "status:", hideNone: true } };
    const { data: plans } = await call("POST", "/api/views", {
      name: "Plans",
      query: "#plans",
      layout: "board",
      options,
    });
    const copy = await call("POST", `/api/views/${plans.id}/copy`);
    expect([copy.status, copy.data]).toEqual([
      201,
      expect.objectContaining({ name: "Plans copy", query: "#plans", layout: "board", options }),
    ]);
    expect(copy.data.id).not.toBe(plans.id);

    // A name in the trash is taken too, so the next free one is chosen.
    await call("DELETE", `/api/views/${copy.data.id}`);
    expect((await call("POST", `/api/views/${plans.id}/copy`)).data.name).toBe("Plans copy 2");

    // A name at the length limit keeps its suffix: the name is what's cut.
    const { data: long } = await call("POST", "/api/views", { name: "L".repeat(64), query: "#l" });
    const longCopy = (await call("POST", `/api/views/${long.id}/copy`)).data.name as string;
    expect([longCopy.length, longCopy.endsWith(" copy")]).toEqual([64, true]);

    const named = await call("POST", `/api/views/${plans.id}/copy`, { name: "Plans again" });
    expect([named.status, named.data.name]).toEqual([201, "Plans again"]);
    const cases: [string, unknown, number, string][] = [
      [`/api/views/${plans.id}/copy`, { name: "plans" }, 409, "viewExists"],
      [`/api/views/${plans.id}/copy`, { name: "PLANS COPY" }, 409, "viewNameInTrash"],
      [`/api/views/${plans.id}/copy`, { name: " " }, 400, "invalidBody"],
      ["/api/views/nope/copy", undefined, 404, "viewNotFound"],
      [`/api/views/${copy.data.id}/copy`, undefined, 404, "viewNotFound"],
    ];
    for (const [url, body, status, code] of cases) {
      const res = await call("POST", url, body);
      expect([url, body, res.status, res.data.error]).toEqual([url, body, status, code]);
    }
  });

  test("view edits refuse what no layout can show", async () => {
    const { data: work } = await call("POST", "/api/views", { name: "Work", query: "#work" });
    await call("POST", "/api/views", { name: "Home", query: "#home" });
    const path = `/api/views/${work.id}`;
    const cases: [string, string, unknown, number, string][] = [
      ["POST", "/api/views", { name: "x", query: "x", layout: "calendar" }, 400, "invalidLayout"],
      ["POST", "/api/views", { name: "x", query: "x", options: [] }, 400, "invalidViewOptions"],
      [
        "POST",
        "/api/views",
        { name: "x", query: "x", options: { sort: { by: "a:b" } } },
        400,
        "invalidViewOptions",
      ],
      ["PATCH", path, { layout: 3 }, 400, "invalidLayout"],
      ["PATCH", path, { options: { sort: "title" } }, 400, "invalidViewOptions"],
      ["PATCH", path, { options: { groupBy: { by: "prefix" } } }, 400, "invalidViewOptions"],
      ["PATCH", path, { options: { rowsBy: "author" } }, 400, "invalidViewOptions"],
      ["PATCH", path, { options: { groups: [] } }, 400, "invalidViewOptions"],
      ["PATCH", path, { options: { groups: { doing: 2 } } }, 400, "invalidViewOptions"],
      ["PATCH", path, { options: { groups: { doing: { limit: 0 } } } }, 400, "invalidViewOptions"],
      [
        "PATCH",
        path,
        { options: { groups: { done: { latest: 2.5 } } } },
        400,
        "invalidViewOptions",
      ],
      ["PATCH", path, { options: { groupBy: { by: "assignee" } } }, 400, "invalidViewOptions"],
      [
        "PATCH",
        path,
        { options: { groupBy: { by: "tags", tags: ["a"], hideNone: "yes" } } },
        400,
        "invalidViewOptions",
      ],
      ["PATCH", path, { name: " " }, 400, "invalidBody"],
      ["PATCH", path, { query: "" }, 400, "invalidBody"],
      ["PATCH", path, [], 400, "invalidBody"],
      ["PATCH", path, { name: "HOME" }, 409, "viewExists"],
      ["PATCH", "/api/views/nope", { name: "y" }, 404, "viewNotFound"],
    ];
    for (const [method, url, body, status, code] of cases) {
      const res = await call(method, url, body);
      expect([method, body, res.status, res.data.error]).toEqual([method, body, status, code]);
    }
    // Only a case change of its own name: no other view has it.
    expect((await call("PATCH", path, { name: "WORK" })).data.name).toBe("WORK");
  });

  test("the contract documents the view endpoints, layouts and errors", async () => {
    const doc = (await call("GET", "/openapi.json")).data;
    expect(Object.keys(doc.paths["/api/views/{id}"])).toEqual(["patch", "delete"]);
    expect(Object.keys(doc.paths["/api/views/{id}/copy"])).toEqual(["parameters", "post"]);
    expect(doc.components.schemas.View.properties.options.description).toContain("retainKeys");
    expect(doc.components.schemas.View.properties.layout.enum).toEqual([...LAYOUT_KEYS, null]);
    expect(doc.components.schemas.Error.properties.error.enum).toEqual(
      expect.arrayContaining(["invalidLayout", "invalidViewOptions"]),
    );
  });

  test("pins: at most eight, in the order pinned, without touching the note", async () => {
    const ids: string[] = [];
    for (const body of ["a", "b", "c", "d", "e", "f", "g", "h", "i"])
      ids.push((await call("POST", "/api/notes", { body })).data.id);
    const [a, b, c, d, e, f, g, h, i] = ids as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const before = (await call("GET", `/api/notes/${b}`)).data;

    for (const id of [b, a, c, d, e, f, g, h])
      expect((await call("PUT", `/api/pins/${id}`)).status).toBe(204);
    // Already pinned: no change, and no limit hit.
    expect((await call("PUT", `/api/pins/${a}`)).status).toBe(204);
    const pinned = async () => ((await call("GET", "/api/pins")).data as Note[]).map((n) => n.body);
    expect(await pinned()).toEqual(["b", "a", "c", "d", "e", "f", "g", "h"]);
    expect((await call("GET", `/api/notes/${b}`)).data).toEqual(before);
    expect((await call("GET", `/api/notes/${b}/revisions`)).data).toHaveLength(1);

    const refused = await call("PUT", `/api/pins/${i}`);
    expect([refused.status, refused.data.error]).toEqual([409, "pinLimit"]);
    for (const method of ["PUT", "DELETE"]) {
      const res = await call(method, "/api/pins/nope");
      expect([method, res.status, res.data.error]).toEqual([method, 404, "noteNotFound"]);
    }

    expect((await call("DELETE", `/api/pins/${a}`)).status).toBe(204);
    expect((await call("DELETE", `/api/pins/${a}`)).status).toBe(204);
    expect((await call("PUT", `/api/pins/${i}`)).status).toBe(204);
    // A deleted note leaves its pin behind with it.
    await call("DELETE", `/api/notes/${c}`);
    expect(await pinned()).toEqual(["b", "d", "e", "f", "g", "h", "i"]);
  });

  test("patch, append, delete", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "log" });
    const patched = (
      await call("PATCH", `/api/notes/${n.id}`, { title: "Build log", tags: ["log"] })
    ).data;
    expect(patched).toMatchObject({ title: "Build log", tags: ["log"], body: "log" });

    await call("POST", `/api/notes/${n.id}/append`, { text: "step 1 ok" });
    const appended = (await call("POST", `/api/notes/${n.id}/append`, "step 2 ok")).data;
    expect(appended.body).toBe("log\nstep 1 ok\nstep 2 ok");
    // Search index follows updates.
    expect((await call("GET", "/api/notes?q=step")).data).toHaveLength(1);

    expect((await call("DELETE", `/api/notes/${n.id}`)).status).toBe(204);
    expect((await call("GET", `/api/notes/${n.id}`)).status).toBe(404);
    expect((await call("GET", "/api/notes?q=step")).data).toHaveLength(0);
  });

  test("errors carry a stable code and a readable message", async () => {
    const cases: [string, string, unknown, number, string][] = [
      ["POST", "/api/notes", { body: "" }, 400, "emptyNote"],
      ["POST", "/api/notes", { body: 1 }, 400, "invalidBody"],
      ["POST", "/api/notes", { tags: [1] }, 400, "invalidBody"],
      ["PATCH", "/api/notes/nope", { body: "x" }, 404, "noteNotFound"],
      ["DELETE", "/api/notes/nope", undefined, 404, "noteNotFound"],
      ["POST", "/api/notes/nope/append", "x", 404, "noteNotFound"],
      ["POST", "/api/notes/nope/append", "", 400, "emptyAppend"],
      ["GET", "/api/nothing-here", undefined, 404, "notFound"],
    ];
    for (const [method, path, body, status, code] of cases) {
      const res = await call(method, path, body);
      expect([method, path, res.status, res.data.error]).toEqual([method, path, status, code]);
      expect(typeof res.data.message).toBe("string");
    }
    const bad = await fetch(new URL("/api/notes", server!.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{nope",
    });
    expect((await bad.json()).error).toBe("invalidJson");
  });

  test("wrong method is 405 with Allow", async () => {
    const res = await call("PUT", "/api/notes");
    expect(res.status).toBe(405);
    expect(res.data.error).toBe("methodNotAllowed");
    expect(res.headers.get("allow")).toBe("GET, POST");
  });

  test("bearer token auth", async () => {
    await boot("s3cret");
    const health = await call("GET", "/api/health");
    // Open to anyone, with the commit it was built from: from source, dev.
    expect([health.status, health.data]).toEqual([200, { ok: true, version: "dev" }]);
    const denied = await call("GET", "/api/notes");
    expect([denied.status, denied.data.error]).toEqual([401, "unauthorized"]);
    expect(
      (await call("GET", "/api/notes", undefined, { authorization: "Bearer wrong" })).status,
    ).toBe(401);
    expect(
      (await call("GET", "/api/notes", undefined, { authorization: "Bearer s3cret" })).status,
    ).toBe(200);
  });

  test("history: revisions per author, diffs between them", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "# Plan\n- one" });
    // The same author saving again soon is the same editing session.
    await call("PATCH", `/api/notes/${n.id}`, { body: "# Plan\n- one\n- two" });
    await call("POST", `/api/notes/${n.id}/append`, "- three", { "x-pad-author": "claude-code" });
    // A save that changes nothing isn't an edit.
    await call("PATCH", `/api/notes/${n.id}`, { title: "Plan" }, { "x-pad-author": "claude-code" });

    const { data: revs } = await call("GET", `/api/notes/${n.id}/revisions`);
    expect(revs.map((r: any) => [r.author, r.added, r.removed])).toEqual([
      ["claude-code", 1, 0],
      ["human", 3, 0],
    ]);
    expect(revs[0].body).toBeUndefined();

    const latest = await call("GET", `/api/notes/${n.id}/diff`);
    expect(latest.data.from.id).toBe(revs[1].id);
    expect(latest.data.to.id).toBe(revs[0].id);
    expect(latest.data.changes).toEqual({});
    expect(latest.data.diff).toContain("\n+- three\n");

    const first = await call("GET", `/api/notes/${n.id}/diff?to=${revs[1].id}`);
    expect(first.data.from).toBeNull();
    expect(first.data.changes.title).toEqual({ from: null, to: "Plan" });
    expect(first.data.diff).toContain("@@ -0,0 +1,3 @@");

    const full = await call("GET", `/api/notes/${n.id}/revisions/${revs[1].id}`);
    expect(full.data.body).toBe("# Plan\n- one\n- two");

    // Since a time before the note existed, everything is new; since now, nothing is.
    const before = await call("GET", `/api/notes/${n.id}/diff?since=2000-01-01T00:00:00Z`);
    expect(before.data.from).toBeNull();
    const now = await call("GET", `/api/notes/${n.id}/diff?since=${new Date().toISOString()}`);
    expect(now.data.diff).toBe("");
  });

  test("history errors", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "x" });
    const cases: [string, number, string][] = [
      ["/api/notes/nope/revisions", 404, "noteNotFound"],
      ["/api/notes/nope/diff", 404, "noteNotFound"],
      [`/api/notes/${n.id}/revisions/999`, 404, "revisionNotFound"],
      [`/api/notes/${n.id}/diff?from=999`, 404, "revisionNotFound"],
      [`/api/notes/${n.id}/diff?to=abc`, 400, "invalidParam"],
      [`/api/notes/${n.id}/diff?since=yesterday`, 400, "invalidParam"],
      [`/api/notes/${n.id}/diff?from=1&since=2026-01-01`, 400, "invalidParam"],
    ];
    for (const [path, status, code] of cases) {
      const res = await call("GET", path);
      expect([path, res.status, res.data.error]).toEqual([path, status, code]);
    }
  });

  test("a deleted note keeps its history in the trash; deleting it for good takes it", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "x" });
    const revisions = () =>
      server!.run(
        Effect.flatMap(SqlClient.SqlClient, (sql) => sql`SELECT COUNT(*) AS n FROM note_revisions`),
      );
    await call("DELETE", `/api/notes/${n.id}`);
    expect(await revisions()).toEqual([{ n: 1 }]);
    await call("DELETE", `/api/trash/notes/${n.id}`);
    expect(await revisions()).toEqual([{ n: 0 }]);
  });

  test("If-Match: a write based on an old version is refused", async () => {
    const { data: n, headers } = await call("POST", "/api/notes", { body: "v1" });
    expect(headers.get("etag")).toStartWith(`"${n.updated_at}~`);

    const ok = await call(
      "PATCH",
      `/api/notes/${n.id}`,
      { body: "v2" },
      { "if-match": `"${n.updated_at}"` },
    );
    expect(ok.status).toBe(200);
    const stale = await call(
      "PATCH",
      `/api/notes/${n.id}`,
      { body: "v3" },
      { "if-match": n.updated_at },
    );
    expect([stale.status, stale.data.error]).toEqual([412, "noteChanged"]);
    expect((await call("GET", `/api/notes/${n.id}`)).data.body).toBe("v2");
    expect(
      (await call("PATCH", `/api/notes/${n.id}`, { body: "v4" }, { "if-match": "*" })).status,
    ).toBe(200);
  });

  test("replace: exact edits in order, all or none, as one revision", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "- [ ] ship\n- [ ] test\nnotes" });
    const path = `/api/notes/${n.id}/replace`;
    // Another author than the note's, so its write is a revision of its own (one author's saves
    // within REVISION_WINDOW_MS fold into one).
    const agent = { "x-pad-author": "agent" };
    const revisions = async () =>
      (await call("GET", `/api/notes/${n.id}/revisions`)).data as { author: string }[];
    const before = (await revisions()).length;

    const done = await call(
      "POST",
      path,
      {
        edits: [
          { old: "- [ ] test", new: "- [x] test" },
          { old: "notes", new: "notes: $& kept as written" },
        ],
      },
      agent,
    );
    expect([done.status, done.data.body]).toEqual([
      200,
      "- [ ] ship\n- [x] test\nnotes: $& kept as written",
    ]);
    expect(done.data.progress).toEqual({ done: 1, total: 2 });
    expect(done.headers.get("etag")).toStartWith(`"${done.data.updated_at}~`);
    const after = await revisions();
    expect([after.length, after[0]?.author]).toEqual([before + 1, "agent"]);

    // The second edit fails, so the first isn't kept either, and nothing is recorded.
    const missing = await call(
      "POST",
      path,
      {
        edits: [
          { old: "ship", new: "shipped" },
          { old: "nowhere", new: "x" },
        ],
      },
      { "x-pad-author": "other" },
    );
    expect([missing.status, missing.data.error]).toEqual([409, "matchNotFound"]);
    expect(missing.data.message).toContain("edits[1]");
    const twice = await call("POST", path, { edits: [{ old: "- [", new: "* [" }] });
    expect([twice.status, twice.data.error]).toEqual([409, "ambiguousMatch"]);
    expect(twice.data.message).toContain("edits[0]");
    expect(twice.data.message).toContain("2 times");
    const kept = await call("GET", `/api/notes/${n.id}`);
    expect([kept.data.body, kept.data.updated_at]).toEqual([done.data.body, done.data.updated_at]);
    expect(await revisions()).toEqual(after);

    const all = await call("POST", path, {
      edits: [{ old: "- [", new: "* [", replace_all: true }],
    });
    expect(all.data.body).toBe("* [ ] ship\n* [x] test\nnotes: $& kept as written");
    // Nothing changed, nothing recorded.
    const recorded = await revisions();
    const same = await call(
      "POST",
      path,
      { edits: [{ old: "ship", new: "ship" }] },
      { "x-pad-author": "someone else" },
    );
    expect([same.status, same.data.updated_at]).toEqual([200, all.data.updated_at]);
    expect(await revisions()).toEqual(recorded);
  });

  test("replace: If-Match refuses an edit of an old version", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "v1" });
    const path = `/api/notes/${n.id}/replace`;
    const ok = await call(
      "POST",
      path,
      { edits: [{ old: "v1", new: "v2" }] },
      {
        "if-match": `"${n.updated_at}"`,
      },
    );
    expect(ok.status).toBe(200);
    const stale = await call(
      "POST",
      path,
      { edits: [{ old: "v2", new: "v3" }] },
      {
        "if-match": n.updated_at,
      },
    );
    expect([stale.status, stale.data.error]).toEqual([412, "noteChanged"]);
    expect((await call("GET", `/api/notes/${n.id}`)).data.body).toBe("v2");
  });

  test("replace: refuses edits of the wrong shape and notes that aren't there", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "text" });
    const path = `/api/notes/${n.id}/replace`;
    const bad: unknown[] = [
      {},
      { edits: [] },
      { edits: "text" },
      { edits: [{ old: "", new: "x" }] },
      { edits: [{ new: "x" }] },
      { edits: [{ old: "text", new: 1 }] },
      { edits: [{ old: "text" }] },
      { edits: [{ old: "text", new: "x", replace_all: "yes" }] },
      { edits: ["text"] },
    ];
    for (const body of bad) {
      const res = await call("POST", path, body);
      expect([body, res.status, res.data.error]).toEqual([body, 400, "invalidBody"]);
    }
    expect((await call("POST", path, { edits: ["text"] })).data.message).toBe(
      "edits[0] must be an object",
    );
    const edits = [{ old: "text", new: "x" }];
    expect((await call("POST", "/api/notes/nope/replace", { edits })).data.error).toBe(
      "noteNotFound",
    );
    await call("DELETE", `/api/notes/${n.id}`);
    const trashed = await call("POST", path, { edits });
    expect([trashed.status, trashed.data.error]).toEqual([404, "noteNotFound"]);

    const doc = (await call("GET", "/openapi.json")).data;
    expect(Object.keys(doc.paths["/api/notes/{id}/replace"])).toEqual(["parameters", "post"]);
    expect(doc.components.schemas.Error.properties.error.enum).toEqual(
      expect.arrayContaining(["matchNotFound", "ambiguousMatch"]),
    );
  });

  test("concurrent appends to one note all land", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "log" });
    const lines = Array.from({ length: 25 }, (_, i) => `line ${i}`);
    await Promise.all(lines.map((line) => call("POST", `/api/notes/${n.id}/append`, line)));
    const body: string = (await call("GET", `/api/notes/${n.id}`)).data.body;
    expect(body.split("\n").toSorted()).toEqual(["log", ...lines].toSorted());
  });

  test("of two writes based on the same version, exactly one wins", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "v1" });
    const ifMatch = { "if-match": `"${n.updated_at}"` };
    const results = await Promise.all([
      call("PATCH", `/api/notes/${n.id}`, { body: "left" }, ifMatch),
      call("PATCH", `/api/notes/${n.id}`, { body: "right" }, ifMatch),
    ]);
    expect(results.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([200, 412]);
  });

  test("a client-chosen id makes a create safe to retry", async () => {
    const first = await call("POST", "/api/notes", { id: "offline-note-1", body: "made offline" });
    expect([first.status, first.data.id]).toEqual([201, "offline-note-1"]);
    const again = await call("POST", "/api/notes", { id: "offline-note-1", body: "made offline" });
    expect([again.status, again.data.error]).toEqual([409, "noteExists"]);
    const bad = await call("POST", "/api/notes", { id: "a/b", body: "x" });
    expect([bad.status, bad.data.error]).toEqual([400, "invalidBody"]);
  });

  test("discovery endpoints and PWA files", async () => {
    const { paths } = (await call("GET", "/openapi.json")).data;
    expect(paths["/api/notes"]).toBeDefined();
    // Generators read a path's shared parameters as a list.
    expect(paths["/api/notes/{id}/append"].parameters).toBeArray();
    const llms = await call("GET", "/llms.txt");
    expect(llms.data).toContain(`${server!.url.origin}/api/notes`);
    // An agent reads it whole, so it stays an index: detail is a page or a schema it asks for.
    expect(llms.data.length).toBeLessThan(16_000);
    for (const page of docsPages("en")) expect(llms.data).toContain(`- ${page.name}: `);
    const sw = await call("GET", "/sw.js");
    expect([sw.status, sw.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect((await call("GET", "/manifest.webmanifest")).headers.get("content-type")).toBe(
      "application/manifest+json",
    );
  });

  test("the markdown dialect of a note body is written down in the contract", async () => {
    const openapi = (await call("GET", "/openapi.json")).data;
    expect(openapi.components.schemas.Note.properties.body.description).toBe(DIALECT);
    expect(DIALECT).toContain(`dialect v${DIALECT_VERSION}`);
  });

  test("GET /api/components describes every registered component with canonical TOML examples", async () => {
    const res = await call("GET", "/api/components");
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      dialect_version: DIALECT_VERSION,
      format: "toml",
    });
    const names = (res.data.components as { name: string }[]).map((c) => c.name);
    expect(names).toEqual([
      "pad-view",
      "pad-stat",
      "pad-total",
      "pad-progress",
      "pad-history",
      "pad-chart",
      "pad-form",
      "pad-input",
      "pad-row",
    ]);
    for (const comp of res.data.components as {
      name: string;
      fence: string;
      fields: { name: string }[];
      examples: { block: string }[];
    }[]) {
      expect(comp.fields.length).toBeGreaterThan(0);
      expect(comp.examples.length).toBeGreaterThan(0);
    }

    const openapi = (await call("GET", "/openapi.json")).data;
    expect(openapi.paths["/api/components"]).toBeDefined();
  });

  test("GET /api/components/{name} answers one component in the catalog's shape, or 404", async () => {
    const all = (await call("GET", "/api/components")).data;
    for (const component of all.components as { name: string }[]) {
      const one = await call("GET", `/api/components/${component.name}`);
      expect([one.status, one.data]).toEqual([200, { ...all, components: [component] }]);
    }
    const none = await call("GET", "/api/components/pad-nothing");
    expect([none.status, none.data.error]).toEqual([404, "componentNotFound"]);
  });

  test("GET /api/components/{name}/previews shows every example with something in it, and none of the account's notes", async () => {
    await call("POST", "/api/notes", { title: "Mine", tags: ["launch", "status:todo"] });
    const previews = async (name: string) =>
      (await call("GET", `/api/components/${name}/previews`)).data as ComponentPreview[];
    for (const { name, examples } of COMPONENT_DOCS) {
      const shown = await previews(name);
      expect(shown.map((p) => p.block)).toEqual(examples.map((e) => e.block));
      for (const [i, { note }] of shown.entries()) {
        // Only a form and an input read no notes.
        expect([name, note === null]).toEqual([name, !examples[i]!.sample_data]);
        if (!note) continue;
        expect(JSON.stringify(note)).not.toContain("Mine");
        const empty = [
          ...note.embeds.filter((e) => !e.notes.length),
          ...note.stats.filter((s) => !s.count),
          ...[...(note.totals ?? []), ...(note.progress ?? [])].filter(
            ({ answer }) => !answer?.groups.length && !answer?.totals.some((total) => total.value),
          ),
          ...(note.histories ?? []).filter((h) => (h.rows?.length ?? 0) < 2),
          ...(note.charts ?? []).filter((c) => ((c.rows ?? c.answer?.groups)?.length ?? 0) < 2),
        ];
        expect([name, i, empty]).toEqual([name, i, []]);
      }
    }
    expect(JSON.stringify((await previews("pad-progress"))[0]!.note!.progress)).toContain('"2000');
    expect((await previews("pad-stat"))[0]!.note!.stats[0]!.count).toBe(2);
    expect((await call("GET", "/api/components/pad-nothing/previews")).status).toBe(404);
  });

  test("GET /api/docs lists and searches pages in a language, and /api/docs/{name} reads one", async () => {
    const all = (await call("GET", "/api/docs")).data as { name: string }[];
    expect(all.map((page) => page.name)).toContain("search");
    const found = await call("GET", "/api/docs?q=formulario&lang=pt-BR");
    expect(found.data[0]).toMatchObject({
      name: "pad-form",
      title: "Um formulário (pad-form)",
      group: "components",
    });
    for (const { name } of all) {
      const page = await call("GET", `/api/docs/${name}?lang=pt-BR`);
      expect([page.status, page.data.name, page.data.lang]).toEqual([200, name, "pt-BR"]);
    }
    expect((await call("GET", "/api/docs/search")).data.lang).toBe("en");
    const none = await call("GET", "/api/docs/nothing");
    expect([none.status, none.data.error]).toEqual([404, "docsPageNotFound"]);
    for (const path of ["/api/docs?lang=fr", "/api/docs/search?lang=fr"]) {
      const other = await call("GET", path);
      expect([other.status, other.data.error]).toEqual([400, "invalidParam"]);
    }
  });
});

describe("conditional reads of the polled collections", () => {
  const COLLECTIONS = [
    "/api/notes",
    "/api/notes/count",
    "/api/tags",
    "/api/views",
    "/api/pins",
    "/api/spaces",
    "/api/shares",
  ];

  /** What a polling client holds: the ETag of its last answer. */
  const etagOf = async (path: string) => {
    const etag = (await call("GET", path)).headers.get("etag");
    expect(etag).toBeTruthy();
    return etag!;
  };

  test("each answers with an ETag and asks to be revalidated, never reused blindly", async () => {
    for (const path of COLLECTIONS) {
      const res = await call("GET", path);
      expect([path, res.status, res.headers.get("cache-control")]).toEqual([
        path,
        200,
        "private, no-cache",
      ]);
      expect(res.headers.get("etag")).toBeTruthy();
    }
  });

  test("the ETag sent back gets 304 with no body, and again until something is written", async () => {
    await call("POST", "/api/notes", { body: "one" });
    for (const path of COLLECTIONS) {
      const etag = await etagOf(path);
      for (let poll = 0; poll < 2; poll++) {
        const res = await call("GET", path, undefined, { "if-none-match": etag });
        expect([path, res.status, res.data, res.headers.get("etag")]).toEqual([
          path,
          304,
          null,
          etag,
        ]);
      }
    }
  });

  test("an ETag from before a write is answered in full, with a new ETag", async () => {
    const created = (await call("POST", "/api/notes", { body: "one", tags: ["a"] })).data as Note;
    const writes: [string, () => Promise<unknown>][] = [
      ["/api/notes", () => call("PATCH", `/api/notes/${created.id}`, { body: "two" })],
      ["/api/tags", () => call("PATCH", `/api/notes/${created.id}`, { tags: ["b"] })],
      ["/api/pins", () => call("PUT", `/api/pins/${created.id}`)],
      ["/api/views", () => call("POST", "/api/views", { name: "mine", query: "#b" })],
      // Editing a view writes no new row, and a poll must still see the new layout.
      [
        "/api/views",
        async () => {
          const [view] = (await call("GET", "/api/views")).data as { id: string }[];
          return call("PATCH", `/api/views/${view!.id}`, { layout: "table" });
        },
      ],
      ["/api/notes", () => call("DELETE", `/api/notes/${created.id}`)],
    ];
    for (const [path, write] of writes) {
      const stale = await etagOf(path);
      await write();
      const res = await call("GET", path, undefined, { "if-none-match": stale });
      expect([path, res.status]).toEqual([path, 200]);
      expect(res.headers.get("etag")).not.toBe(stale);
    }
  });

  test("a read that changes nothing keeps the ETag", async () => {
    await call("POST", "/api/notes", { body: "one" });
    const etag = await etagOf("/api/notes");
    await call("GET", "/api/notes");
    await call("GET", "/api/tags");
    expect(await etagOf("/api/notes")).toBe(etag);
  });

  test("a weak ETag, a list of them and * all match, as a proxy that compresses may send", async () => {
    const etag = await etagOf("/api/notes");
    for (const header of [etag.replace(/^W\//, ""), `"other", ${etag}`, "*"])
      expect([
        header,
        (await call("GET", "/api/notes", undefined, { "if-none-match": header })).status,
      ]).toEqual([header, 304]);
    expect(
      (await call("GET", "/api/notes", undefined, { "if-none-match": '"other"' })).status,
    ).toBe(200);
  });

  test("the ETag is the same whatever the query, and the list is still filtered by it", async () => {
    await call("POST", "/api/notes", { body: "coffee", tags: ["shop"] });
    await call("POST", "/api/notes", { body: "tea" });
    const etag = await etagOf("/api/notes");
    const filtered = await call("GET", "/api/notes?q=coffee");
    expect([filtered.status, filtered.data]).toEqual([
      200,
      [expect.objectContaining({ body: "coffee" })],
    ]);
    expect(filtered.headers.get("etag")).toBe(etag);
  });

  test("a restart never matches an ETag from before it, even on the same data", async () => {
    const first = await etagOf("/api/notes");
    await server?.stop();
    server = undefined;
    expect(await etagOf("/api/notes")).not.toBe(first);
  });

  test("a client without the token gets 401, not a 304 that confirms nothing changed", async () => {
    await boot("secret");
    const res = await call("GET", "/api/notes", undefined, { "if-none-match": "*" });
    expect([res.status, res.data.error, res.headers.get("etag")]).toEqual([
      401,
      "unauthorized",
      null,
    ]);
  });

  test("the contract documents the ETag and the 304 of each collection", async () => {
    const { paths } = (await call("GET", "/openapi.json")).data;
    for (const path of COLLECTIONS) {
      const get = paths[path].get;
      expect([path, get.responses[200].headers.ETag]).toEqual([path, expect.anything()]);
      expect([path, get.responses[304]]).toEqual([path, expect.anything()]);
      expect(get.parameters.map((p: { name: string }) => p.name)).toContain("If-None-Match");
    }
  });
});

describe("HTTP standards", () => {
  const raw = async (
    method: string,
    path: string,
    body?: BodyInit,
    headers: Record<string, string> = {},
  ) => {
    const s = server ?? (await boot());
    const res = await fetch(new URL(path, s.url), {
      method,
      headers,
      ...(body !== undefined && { body }),
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, headers: res.headers, data };
  };

  test("a note's ETag follows the pages around it, while its version stays", async () => {
    const page = (await call("POST", "/api/notes", { body: "page" })).data as Note;
    const under = { body: "under it", parent_id: page.id };
    const note = (await call("POST", "/api/notes", under)).data as Note;
    const held = async (id: string) => (await call("GET", `/api/notes/${id}`)).headers.get("etag")!;
    const again = (id: string, etag: string) =>
      call("GET", `/api/notes/${id}`, undefined, { "if-none-match": etag });
    const [pageTag, noteTag] = [await held(page.id), await held(note.id)];
    expect((await again(page.id, pageTag)).status).toBe(304);

    await call("POST", "/api/notes", under);
    expect((await again(page.id, pageTag)).data).toMatchObject({ subpages: 2 });
    await call("DELETE", `/api/notes/${page.id}`);
    expect((await again(note.id, noteTag)).data).toMatchObject({ parent_id: null });

    // Neither is a change of the note, so an edit based on the old answer still goes through.
    const edit = await call(
      "PATCH",
      `/api/notes/${note.id}`,
      { body: "mine" },
      { "if-match": noteTag },
    );
    expect(edit.status).toBe(200);
  });

  test("no-op PATCH keeps updated_at, ETag, polled version and history; stale If-Match still refuses", async () => {
    const page = (await call("POST", "/api/notes", { body: "# Project" })).data as Note;
    const created = await call("POST", "/api/notes", {
      body: "# Plan\nline one",
      tags: ["Home"],
      parent_id: page.id,
    });
    const note = created.data as Note;
    const etag = created.headers.get("etag")!;
    const listEtag = (await call("GET", "/api/notes")).headers.get("etag")!;
    const revisionsBefore = (await call("GET", `/api/notes/${note.id}/revisions`)).data;

    // Every flavour of no-op: empty patch, identical fields, whitespace title deriving the same
    // title, unnormalized tags normalizing to the same list, and same parent_id.
    const noops = [
      {},
      { title: "Plan", body: "# Plan\nline one", tags: ["HOME", "home"] },
      { title: "   " },
      { parent_id: page.id },
    ];
    for (const patch of noops) {
      const res = await call("PATCH", `/api/notes/${note.id}`, patch, {
        "x-pad-author": "someone-else",
      });
      expect([patch, res.status, res.data.updated_at, res.headers.get("etag")]).toEqual([
        patch,
        200,
        note.updated_at,
        etag,
      ]);
    }
    // Nothing was written: the polled collection ETag and revision list didn't move.
    expect((await call("GET", "/api/notes", undefined, { "if-none-match": listEtag })).status).toBe(
      304,
    );
    expect((await call("GET", `/api/notes/${note.id}/revisions`)).data).toEqual(revisionsBefore);

    // Another client holding the original ETag still succeeds, while a stale If-Match on a no-op
    // is still refused with 412.
    const staleNoop = await call(
      "PATCH",
      `/api/notes/${note.id}`,
      { title: "Plan" },
      { "if-match": '"2000-01-01T00:00:00.000Z"' },
    );
    expect([staleNoop.status, staleNoop.data.error]).toEqual([412, "noteChanged"]);
    expect(
      (await call("PATCH", `/api/notes/${note.id}`, { body: "changed" }, { "if-match": etag }))
        .status,
    ).toBe(200);
  });

  test("201 Created responses carry Location", async () => {
    const note = await call("POST", "/api/notes", { body: "located" });
    expect([note.status, note.headers.get("location")]).toEqual([
      201,
      `/api/notes/${note.data.id}`,
    ]);

    const view = await call("POST", "/api/views", { name: "Located", query: "#loc" });
    expect([view.status, view.headers.get("location")]).toEqual([
      201,
      `/api/views/${view.data.id}`,
    ]);

    const copy = await call("POST", `/api/views/${view.data.id}/copy`);
    expect([copy.status, copy.headers.get("location")]).toEqual([
      201,
      `/api/views/${copy.data.id}`,
    ]);

    const firstShare = await call("POST", `/api/notes/${note.data.id}/share`);
    expect([firstShare.status, firstShare.headers.get("location")]).toEqual([
      201,
      `/api/notes/${note.data.id}/share`,
    ]);
    const existingShare = await call("POST", `/api/notes/${note.data.id}/share`);
    expect([existingShare.status, existingShare.headers.get("location")]).toEqual([200, null]);
  });

  test("If-Match is honoured on DELETE and append, as on PATCH and replace", async () => {
    const { data: n } = await call("POST", "/api/notes", { body: "v1" });
    const appended = await call(
      "POST",
      `/api/notes/${n.id}/append`,
      { text: "v2" },
      { "if-match": `"${n.updated_at}"` },
    );
    expect([appended.status, appended.data.body]).toEqual([200, "v1\nv2"]);

    const staleAppend = await call(
      "POST",
      `/api/notes/${n.id}/append`,
      { text: "lost" },
      { "if-match": n.updated_at },
    );
    expect([staleAppend.status, staleAppend.data.error]).toEqual([412, "noteChanged"]);
    expect((await call("GET", `/api/notes/${n.id}`)).data.body).toBe("v1\nv2");

    const staleDelete = await call("DELETE", `/api/notes/${n.id}`, undefined, {
      "if-match": n.updated_at,
    });
    expect([staleDelete.status, staleDelete.data.error]).toEqual([412, "noteChanged"]);
    expect((await call("GET", `/api/notes/${n.id}`)).status).toBe(200);

    const deleted = await call("DELETE", `/api/notes/${n.id}`, undefined, {
      "if-match": `"${appended.data.updated_at}"`,
    });
    expect(deleted.status).toBe(204);
    expect((await call("GET", `/api/notes/${n.id}`)).status).toBe(404);
  });

  test("GET /api/notes/{id} answers 304 to a matching If-None-Match", async () => {
    const { data: n, headers } = await call("POST", "/api/notes", { body: "cached" });
    const etag = headers.get("etag")!;

    for (const inm of [etag, `W/${etag}`, `"other", ${etag}`, "*"]) {
      const res = await call("GET", `/api/notes/${n.id}`, undefined, { "if-none-match": inm });
      expect([inm, res.status, res.data, res.headers.get("etag")]).toEqual([inm, 304, null, etag]);
    }

    const stale = await call("GET", `/api/notes/${n.id}`, undefined, { "if-none-match": '"old"' });
    expect([stale.status, stale.data.body, stale.headers.get("etag")]).toEqual([
      200,
      "cached",
      etag,
    ]);

    const updated = await call("PATCH", `/api/notes/${n.id}`, { body: "fresh" });
    const refetched = await call("GET", `/api/notes/${n.id}`, undefined, { "if-none-match": etag });
    expect([refetched.status, refetched.data.body, refetched.headers.get("etag")]).toEqual([
      200,
      "fresh",
      updated.headers.get("etag"),
    ]);

    expect(
      (await call("GET", "/api/notes/missing-0001", undefined, { "if-none-match": "*" })).status,
    ).toBe(404);
  });

  test("unauthorized GET /api/notes/{id} with If-None-Match gets 401, not 304", async () => {
    await boot("secret");
    const { data: n } = await call(
      "POST",
      "/api/notes",
      { body: "private" },
      { authorization: "Bearer secret" },
    );
    const res = await call("GET", `/api/notes/${n.id}`, undefined, { "if-none-match": "*" });
    expect([res.status, res.data.error]).toEqual([401, "unauthorized"]);
  });

  test("application/merge-patch+json and any +json media type are read as JSON", async () => {
    const note = (
      await raw("POST", "/api/notes", JSON.stringify({ title: "Custom", body: "v1" }), {
        "content-type": "application/vnd.pad+json; charset=utf-8",
      })
    ).data as Note;
    expect([note.title, note.body]).toEqual(["Custom", "v1"]);

    // Sending merge-patch+json to PATCH /api/notes/{id} parses it as JSON rather than storing it
    // as the raw markdown body.
    const patchedNote = await raw(
      "PATCH",
      `/api/notes/${note.id}`,
      JSON.stringify({ title: "Patched" }),
      { "content-type": "application/merge-patch+json" },
    );
    expect([patchedNote.status, patchedNote.data.title, patchedNote.data.body]).toEqual([
      200,
      "Patched",
      "v1",
    ]);

    const view = (
      await call("POST", "/api/views", {
        name: "Board",
        query: "#work",
        layout: "board",
        options: { sort: { by: "title", desc: true } },
      })
    ).data;
    const patchedView = await raw(
      "PATCH",
      `/api/views/${view.id}`,
      JSON.stringify({ options: { sort: { desc: null } } }),
      { "content-type": "application/merge-patch+json; charset=utf-8" },
    );
    expect([patchedView.status, patchedView.data.options]).toEqual([
      200,
      { sort: { by: "title" } },
    ]);
  });

  test("unknown Content-Type answers 415 unsupportedMediaType (with Accept-Patch on PATCH)", async () => {
    const note = (await call("POST", "/api/notes", { body: "v1" })).data as Note;
    const view = (await call("POST", "/api/views", { name: "V", query: "#v" })).data;

    const endpoints: [string, string, string, boolean][] = [
      ["POST", "/api/notes", "application/xml", false],
      ["PATCH", `/api/notes/${note.id}`, "multipart/form-data; boundary=abc", true],
      ["POST", `/api/notes/${note.id}/append`, "application/octet-stream", false],
      ["POST", `/api/notes/${note.id}/replace`, "application/xml", false],
      ["POST", `/api/notes/${note.id}/share`, "application/xml", false],
      ["POST", "/api/views", "application/octet-stream", false],
      ["PATCH", `/api/views/${view.id}`, "application/xml", true],
      ["POST", `/api/views/${view.id}/copy`, "application/xml", false],
      ["POST", "/api/import", "multipart/form-data; boundary=abc", false],
    ];
    for (const [method, path, contentType, isPatch] of endpoints) {
      const res = await raw(method, path, "<body/>", { "content-type": contentType });
      expect([method, path, res.status, res.data.error]).toEqual([
        method,
        path,
        415,
        "unsupportedMediaType",
      ]);
      expect(res.data.message).toContain("application/json");
      if (isPatch) expect(res.headers.get("accept-patch")).toContain("application/json");
      else expect(res.headers.get("accept-patch")).toBeNull();
    }
    const viewPatch415 = await raw("PATCH", `/api/views/${view.id}`, "<v/>", {
      "content-type": "application/xml",
    });
    expect(viewPatch415.headers.get("accept-patch")).toContain("application/merge-patch+json");
  });

  test("text/plain, form-encoded and untyped bodies keep working where they do today", async () => {
    const s = server ?? (await boot());
    // Form-encoded (curl -d) is kept as sent, not URL-decoded.
    const form = await raw("POST", "/api/notes", "a=1&b=2+3", {
      "content-type": "application/x-www-form-urlencoded",
    });
    expect([form.status, form.data.body]).toEqual([201, "a=1&b=2+3"]);

    // text/plain and form-encoded on PATCH and append.
    const plainPatch = await raw("PATCH", `/api/notes/${form.data.id}`, "plain body", {
      "content-type": "text/plain; charset=utf-8",
    });
    expect([plainPatch.status, plainPatch.data.body]).toEqual([200, "plain body"]);

    const formAppend = await raw("POST", `/api/notes/${form.data.id}/append`, "k=v&x=1", {
      "content-type": "application/x-www-form-urlencoded",
    });
    expect([formAppend.status, formAppend.data.body]).toEqual([200, "plain body\nk=v&x=1"]);

    // Untyped body (no Content-Type header at all, using raw Uint8Array so fetch doesn't add text/plain).
    const untyped = await fetch(new URL("/api/notes", s.url), {
      method: "POST",
      body: new TextEncoder().encode("untyped note"),
    });
    expect(untyped.status).toBe(201);
    expect((await untyped.json()).body).toBe("untyped note");

    // JSON endpoints still accept form-encoded (curl -d '{...}'), text/plain and untyped JSON.
    const curlView = await raw(
      "POST",
      "/api/views",
      JSON.stringify({ name: "From curl", query: "#curl" }),
      { "content-type": "application/x-www-form-urlencoded" },
    );
    expect(curlView.status).toBe(201);

    const untypedReplace = await fetch(new URL(`/api/notes/${form.data.id}/replace`, s.url), {
      method: "POST",
      body: new TextEncoder().encode(JSON.stringify({ edits: [{ old: "plain", new: "updated" }] })),
    });
    expect(untypedReplace.status).toBe(200);

    const plainImport = await raw(
      "POST",
      "/api/import",
      JSON.stringify([{ id: "plain-import-1", body: "imported" }]),
      { "content-type": "text/plain" },
    );
    expect([plainImport.status, plainImport.data.created]).toEqual([200, 1]);
  });
});

describe("links=id on a write", () => {
  const withTarget = async () => {
    const target: Note = (await call("POST", "/api/notes", { title: "Launch plan", body: "x" }))
      .data;
    return target;
  };

  test("create, patch, append and replace name the notes they link to by id", async () => {
    const t = await withTarget();
    const ref = `[[${t.id}|Launch plan]]`;

    const made = (await call("POST", "/api/notes?links=id", { body: "See [[launch plan]]." })).data;
    expect(made.body).toBe(`See ${ref}.`);

    const patched = (
      await call("PATCH", `/api/notes/${made.id}?links=id`, { body: "Now [[Launch plan|it]]" })
    ).data;
    expect(patched.body).toBe(`Now [[${t.id}|it]]`);

    const appended = (
      await call("POST", `/api/notes/${made.id}/append?links=id`, { text: "and [[Launch plan]]" })
    ).data;
    expect(appended.body).toBe(`Now [[${t.id}|it]]\nand ${ref}`);

    const replaced = (
      await call("POST", `/api/notes/${made.id}/replace?links=id`, {
        edits: [{ old: "and ", new: "plus [[Launch Plan]] and [[Nobody]] " }],
      })
    ).data;
    expect(replaced.body).toBe(`Now [[${t.id}|it]]\nplus ${ref} and [[Nobody]] ${ref}`);
  });

  test("without it, links stay as typed; links already by id are not touched", async () => {
    const t = await withTarget();
    const typed = (await call("POST", "/api/notes", { body: "See [[Launch plan]]." })).data;
    expect(typed.body).toBe("See [[Launch plan]].");
    const byId = (await call("POST", "/api/notes?links=id", { body: `[[${t.id}]]` })).data;
    expect(byId.body).toBe(`[[${t.id}]]`);
  });
});
