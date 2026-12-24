import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type TestServer, testServer } from "@test/support";

import type { Note, Template } from "@/shared/domain/domain";

let server: TestServer;
let api: (path: string, init?: RequestInit) => Promise<Response>;

beforeAll(async () => {
  server = await testServer();
  api = (path, init) => fetch(new URL(path, server.url), init);
});

afterAll(() => server.stop());

const post = (body: Record<string, unknown>) =>
  api("/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const create = async (body: Record<string, unknown>) => {
  const res = await post(body);
  expect(res.status).toBe(201);
  return (await res.json()) as Note;
};

const NOW = "2026-03-02T23:30:00-03:00";

describe("GET /api/templates", () => {
  test("lists live kind:template notes, pinned first, then by title; not a bare #template or the trash", async () => {
    await create({ title: "Plain", body: "x", tags: ["template"] });
    const zeta = await create({ title: "zeta review", body: "z", tags: ["kind:template"] });
    await create({ title: "Alpha brief", body: "a", tags: ["kind:template", "project"] });
    const gone = await create({ title: "Gone", body: "g", tags: ["kind:template"] });
    await api(`/api/notes/${gone.id}`, { method: "DELETE" });

    const before = (await (await api("/api/templates")).json()) as Template[];
    expect(before.map((t) => t.title)).toEqual(["Alpha brief", "zeta review"]);
    expect(before[0]).toEqual({
      id: before[0]!.id,
      title: "Alpha brief",
      body: "a",
      tags: ["kind:template", "project"],
      updated_at: before[0]!.updated_at,
    });

    await api(`/api/pins/${zeta.id}`, { method: "PUT" });
    const after = (await (await api("/api/templates")).json()) as Template[];
    expect(after.map((t) => t.title)).toEqual(["zeta review", "Alpha brief"]);
  });

  test("answers 304 while nothing was written", async () => {
    const first = await api("/api/templates");
    const etag = first.headers.get("etag")!;
    const again = await api("/api/templates", { headers: { "if-none-match": etag } });
    expect(again.status).toBe(304);
  });
});

describe("POST /api/notes with template", () => {
  test("by id: fills placeholders on the caller's clock and strips kind:template", async () => {
    const t = await create({
      title: "Meeting {{date}}",
      body: "Held {{datetime}} ({{time}})\n# {{title}}\n{{unknown}}",
      tags: ["kind:template", "meeting"],
    });
    const made = await create({ template: t.id, now: NOW });
    expect(made.id).not.toBe(t.id);
    expect(made.title).toBe("Meeting 2026-03-02");
    expect(made.body).toBe("Held 2026-03-02 23:30 (23:30)\n# Meeting 2026-03-02\n{{unknown}}");
    expect(made.tags).toEqual(["meeting"]);
  });

  test("by exact title in any case, with a given title, tags and parent", async () => {
    const parent = await create({ title: "Project", body: "p" });
    await create({
      title: "Weekly Review",
      body: "Week of {{date}}: {{title}}",
      tags: ["kind:template", "weekly"],
    });
    const made = await create({
      template: "weekly review",
      title: "Review of the quarter",
      tags: ["Extra"],
      parent_id: parent.id,
      now: NOW,
    });
    expect(made.title).toBe("Review of the quarter");
    expect(made.body).toBe("Week of 2026-03-02: Review of the quarter");
    expect(made.tags).toEqual(["weekly", "extra"]);
    expect(made.parent_id).toBe(parent.id);
  });

  test("a given body replaces the template's", async () => {
    await create({ title: "Daily", body: "template body", tags: ["kind:template"] });
    const made = await create({ template: "Daily", body: "mine {{date}}", now: NOW });
    expect(made.body).toBe("mine 2026-03-02");
  });

  test("without now it uses the server's UTC date", async () => {
    await create({ title: "Stamp", body: "{{date}}", tags: ["kind:template"] });
    const made = await create({ template: "Stamp" });
    expect(made.body).toBe(new Date().toISOString().slice(0, 10));
  });

  test("the template itself is untouched, and its checkboxes show no progress while the note's do", async () => {
    const t = await create({
      title: "Checklist",
      body: "- [ ] a\n- [x] b",
      tags: ["kind:template"],
    });
    expect(t.progress).toEqual({ done: 0, total: 0 });
    const made = await create({ template: t.id });
    expect(made.progress).toEqual({ done: 1, total: 2 });
    const reread = (await (await api(`/api/notes/${t.id}`)).json()) as Note;
    expect(reread.progress).toEqual({ done: 0, total: 0 });
    expect(reread.body).toBe("- [ ] a\n- [x] b");
  });

  test("refuses a missing, trashed or non-template note with templateNotFound", async () => {
    const ordinary = await create({ title: "Ordinary", body: "x", tags: ["template"] });
    const trashed = await create({ title: "Trashed", body: "x", tags: ["kind:template"] });
    await api(`/api/notes/${trashed.id}`, { method: "DELETE" });
    for (const template of ["nope", ordinary.id, "Ordinary", trashed.id, "Trashed"]) {
      const res = await post({ template });
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: string }).error).toBe("templateNotFound");
    }
  });

  test("refuses a now it can't read", async () => {
    await create({ title: "Reads", body: "x", tags: ["kind:template"] });
    const res = await post({ template: "Reads", now: "soon" });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("invalidBody");
  });

  test("refuses a title two templates share with ambiguousTemplate, naming their ids; an id still works", async () => {
    const one = await create({ title: "Twin", body: "one", tags: ["kind:template"] });
    const two = await create({ title: "twin", body: "two", tags: ["kind:template"] });
    const res = await post({ template: "TWIN" });
    expect(res.status).toBe(409);
    const refused = (await res.json()) as { error: string; message: string };
    expect(refused.error).toBe("ambiguousTemplate");
    expect(refused.message).toContain(one.id);
    expect(refused.message).toContain(two.id);
    expect((await create({ template: two.id })).body).toBe("two");
  });
});

describe("PATCH /api/notes/:id", () => {
  test("refuses template and now: they only make a note", async () => {
    const note = await create({ title: "Edited", body: "x" });
    for (const extra of [{ template: "Daily" }, { now: NOW }]) {
      const res = await api(`/api/notes/${note.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: "y", ...extra }),
      });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toBe("invalidBody");
    }
    expect(((await (await api(`/api/notes/${note.id}`)).json()) as Note).body).toBe("x");
  });
});
