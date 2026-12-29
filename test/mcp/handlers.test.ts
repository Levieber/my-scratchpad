import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { apiOn, type TestServer, testServer } from "@test/support";
import * as Tool from "effect/ai/Tool";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { Client, Operation, WritingAs } from "@/client/client";
import { ANSWERS, type ToolName } from "@/mcp/answers";
import { Handlers } from "@/mcp/handlers";
import { Notes, UPDATED_LINKS_SHOWN } from "@/mcp/tools";
import type { ActivitySession } from "@/modules/activity/domain/activity";
import { COMPONENT_DOCS, componentsCatalog } from "@/modules/blocks/domain/components";
import type {
  FullRevision,
  Note,
  Revision,
  SharePreview,
  Space,
  Tag,
  Template,
} from "@/shared/domain/domain";

// Runs the MCP tool handlers directly in-process against a real API server (complementing the
// stdio subprocess test in test/mcp/mcp.test.ts).
let server: TestServer;
let layer: Layer.Layer<Effect.Services<typeof Notes>>;

beforeAll(async () => {
  server = await testServer();
  layer = Handlers.pipe(
    Layer.provide(Client.layerWith({ url: server.url.origin, author: "tester" })),
  );
});

afterAll(() => server.stop());

type Revisions = { revisions: Revision[] };

const called = new Set<ToolName>();

const call = (
  name: ToolName,
  params: Record<string, unknown> = {},
  author?: string,
): Promise<unknown> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const handlers = yield* Notes;
      const run = handlers
        .handle(name as never, params as never)
        .pipe(Effect.flatMap(Stream.runCollect), Effect.provideService(Operation, name));
      const [outcome] = yield* author ? Effect.provideService(run, WritingAs, { author }) : run;
      return outcome?.result;
    }).pipe(Effect.provide(layer)),
  ).then((answer) => {
    called.add(name);
    // Whole: a field an answer has and its schema doesn't is one no agent knows of.
    Schema.decodeUnknownSync(ANSWERS[name], {
      onExcessProperty: "error",
      errors: "all",
    })(JSON.parse(JSON.stringify(answer)));
    return answer;
  });

describe("MCP handlers (in-process)", () => {
  test("history and activity say where from, and leave out what isn't known", async () => {
    const made = await fetch(new URL("/api/notes", server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "# By curl" }),
    });
    const { id } = (await made.json()) as Note;
    const [revision] = ((await call("scratchpad_history", { id })) as Revisions).revisions;
    expect(Object.keys(revision!)).not.toContain("client");
    const from = { client: "pad", caller: "codex-cli", model: "gpt-5.5" };
    await fetch(new URL(`/api/notes/${id}/append`, server.url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-pad-author": "codex",
        "x-pad-client": from.client,
        "x-pad-caller": from.caller,
        "x-pad-model": from.model,
      },
      body: JSON.stringify({ text: "more" }),
    });
    expect(((await call("scratchpad_history", { id })) as Revisions).revisions[0]).toMatchObject(
      from,
    );
    const { sessions } = (await call("scratchpad_activity", { target: id })) as {
      sessions: ActivitySession[];
    };
    expect(sessions[0]).toMatchObject({ author: "codex", ...from, entries: [from] });
    expect(Object.keys(sessions[1]!)).not.toContain("client");
    expect(Object.keys(sessions[1]!.entries[0]!)).not.toContain("caller");
    expect(Object.keys(sessions[1]!.entries[0]!)).not.toContain("model");
    expect(await call("scratchpad_activity", { target: id, ...from })).toMatchObject({
      sessions: [{ author: "codex" }],
    });
  });

  test("tags, pins, share preview, revision read and restore revision", async () => {
    const parent = (await call("scratchpad_create", { body: "# Parent" })) as Note;
    const target = (await call("scratchpad_create", { body: "# Linked" })) as Note;
    const note = (await call("scratchpad_create", {
      title: "Original",
      body: `First body linking [[${target.id}]]`,
      tags: ["parity-tag", "reference"],
      parent_id: parent.id,
    })) as Note;

    const { tags } = (await call("scratchpad_tags")) as { tags: Tag[] };
    expect(tags).toContainEqual({ tag: "parity-tag", count: 1 });

    expect(await call("scratchpad_pin", { id: note.id })).toEqual({ pinned: note.id });
    const { notes: pinned } = (await call("scratchpad_pins")) as {
      notes: { id: string; title: string; body?: string }[];
    };
    expect(pinned).toContainEqual(expect.objectContaining({ id: note.id, title: "Original" }));
    expect(pinned[0]?.body).toBeUndefined();
    expect(await call("scratchpad_unpin", { id: note.id })).toEqual({ unpinned: note.id });

    const preview = (await call("scratchpad_share_preview", { id: note.id })) as SharePreview;
    expect(preview).toMatchObject({
      share: null,
      linked: [{ id: target.id, title: "Linked", shared: false }],
    });

    const linked = (await call("scratchpad_links", { id: note.id })) as {
      backlinks: { id: string; title: string; body?: string }[];
      links: { target: string; text: string; note: { id: string; title: string } | null }[];
    };
    expect(linked).toEqual({
      backlinks: [],
      links: [{ target: target.id, text: target.id, note: { id: target.id, title: "Linked" } }],
    });
    const targetLinks = (await call("scratchpad_links", { id: target.id })) as typeof linked;
    expect(targetLinks.backlinks).toContainEqual(
      expect.objectContaining({ id: note.id, title: "Original" }),
    );
    expect(targetLinks.backlinks[0]?.body).toBeUndefined();

    const second = (await call(
      "scratchpad_update",
      { id: note.id, title: "Edited", body: "Second body", tags: ["edited"] },
      "other-agent",
    )) as Note;
    const { revisions: revs } = (await call("scratchpad_history", { id: note.id })) as Revisions;
    expect(revs).toHaveLength(2);
    const firstRevId = revs[1]?.id;
    const firstRev = (await call("scratchpad_revision", {
      id: note.id,
      rev: firstRevId,
    })) as FullRevision;
    expect(firstRev).toMatchObject({ title: "Original", tags: ["parity-tag", "reference"] });

    const past = await call("scratchpad_property_history", {
      id: note.id,
      name: "parity-status",
    });
    expect(past).toEqual({ changes: [] });

    const restored = (await call("scratchpad_restore_revision", {
      id: note.id,
      rev: firstRevId,
      if_match: second.updated_at,
    })) as Note;
    expect(restored.title).toBe("Original");
    expect(await call("scratchpad_get", { id: note.id })).toMatchObject({
      title: "Original",
      body: `First body linking [[${target.id}]]`,
      tags: ["parity-tag", "reference"],
      parent_id: parent.id,
    });

    // Typed by hand, outside MCP (which stores links by id): the kind a rename rewrites.
    const ref = (await (
      await fetch(new URL("/api/notes", server.url), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: "# Ref to Linked\nSee [[Linked]] and [[Linked|it]]." }),
      })
    ).json()) as Note;
    const renamed = (await call(
      "scratchpad_update",
      { id: target.id, title: "Linked v2", update_links: true },
      "renamer",
    )) as Note & { updated_links: { id: string; title: string }[] };
    expect(renamed.title).toBe("Linked v2");
    expect(renamed.updated_links).toEqual([{ id: ref.id, title: "Ref to Linked" }]);
    const refAfter = (await call("scratchpad_get", { id: ref.id })) as Note;
    expect(refAfter.body).toBe("# Ref to Linked\nSee [[Linked v2]] and [[Linked v2|it]].");

    const space = (await call("scratchpad_create", {
      title: "Writing",
      body: "# Writing\nBlog drafts and outlines",
      tags: ["kind:space"],
    })) as Note;
    await call("scratchpad_create", { body: "First draft", parent_id: space.id });
    const { spaces } = (await call("scratchpad_spaces")) as { spaces: Space[] };
    expect(spaces).toContainEqual(
      expect.objectContaining({
        id: space.id,
        title: "Writing",
        description: "Blog drafts and outlines",
        note_count: 1,
        checklist: null,
      }),
    );

    const template = (await call("scratchpad_create", {
      title: "Weekly {{date}}",
      body: "Week of {{date}}",
      tags: ["kind:template", "weekly"],
    })) as Note;
    const { templates } = (await call("scratchpad_templates")) as { templates: Template[] };
    expect(templates).toContainEqual(
      expect.objectContaining({ id: template.id, title: "Weekly {{date}}" }),
    );
    const made = (await call("scratchpad_create", {
      template: template.id,
      now: "2026-03-02T23:30:00-03:00",
    })) as Note;
    expect(made.title).toBe("Weekly 2026-03-02");
    expect(await call("scratchpad_get", { id: made.id })).toMatchObject({
      title: "Weekly 2026-03-02",
      body: "Week of 2026-03-02",
      tags: ["weekly"],
    });
  });

  test("search compares, sorts and reads relative dates in the time zone given", async () => {
    for (const n of ["10", "2"])
      await call("scratchpad_create", { body: `# Seat ${n}`, tags: [`seat:${n}`] });
    const titles = async (params: Record<string, unknown>) =>
      ((await call("scratchpad_search", params)) as { notes: Note[] }).notes.map((n) => n.title);
    expect(await titles({ query: "#seat>0", sort: "seat" })).toEqual(["Seat 2", "Seat 10"]);
    expect(await titles({ query: "#seat>0", sort: "-seat" })).toEqual(["Seat 10", "Seat 2"]);
    expect(await call("scratchpad_count", { query: "#seat<today", tz: "Asia/Tokyo" })).toEqual({
      count: 0,
    });
    const refused = await call("scratchpad_search", { query: "#seat>0", tz: "Nowhere/Here" }).catch(
      (error: unknown) => error,
    );
    expect(refused).toMatchObject({ code: "invalidParam" });
  });

  test("search pages past a limit with offset", async () => {
    for (const n of [1, 2, 3, 4, 5])
      await call("scratchpad_create", { body: `# Ledger ${n}`, tags: ["ledger-page"] });
    const titles = async (params: Record<string, unknown>) =>
      (
        (await call("scratchpad_search", {
          query: "#ledger-page",
          sort: "title",
          ...params,
        })) as { notes: Note[] }
      ).notes.map((n) => n.title);
    expect(await titles({ limit: 2 })).toEqual(["Ledger 1", "Ledger 2"]);
    expect(await titles({ limit: 2, offset: 2 })).toEqual(["Ledger 3", "Ledger 4"]);
    expect(await titles({ limit: 2, offset: 4 })).toEqual(["Ledger 5"]);
    expect(await titles({ limit: 2, offset: 10 })).toEqual([]);
  });

  test("create takes a client id, and a retry with it is refused as noteExists", async () => {
    const id = "retry-id-0001";
    const made = (await call("scratchpad_create", { id, body: "# Once" })) as Note;
    expect(made.id).toBe(id);
    const again = await call("scratchpad_create", { id, body: "# Once" }).catch(
      (error: unknown) => error,
    );
    expect(again).toMatchObject({ code: "noteExists" });
  });

  test("saving or restoring a long note answers a few words, never its text", async () => {
    const form = '```pad-form\n[[field]]\nname = "what"\ntype = "long"\n```';
    const line = "A line that nobody needs to read again.";
    const long = `# Long\n${form}\n${`${line}\n`.repeat(2_000)}`;
    const id = "a-long-note-0001";
    const answers: [tool: ToolName, answer: unknown][] = [];
    const save = async (name: ToolName, params: Record<string, unknown>) => {
      answers.push([name, await call(name, params)]);
    };
    await save("scratchpad_create", { id, body: long, tags: ["long"] });
    await save("scratchpad_append", { id, text: "[[Nobody]]" });
    await save("scratchpad_replace", { id, edits: [{ old: "# Long", new: "# Longer" }] });
    await save("scratchpad_update", { id, body: `${long}more`, title: "Long still" });
    await save("scratchpad_update", { id, title: "Longest", update_links: true });
    const { revisions } = (await call("scratchpad_history", { id })) as Revisions;
    await save("scratchpad_restore_revision", { id, rev: revisions[0]!.id });
    await call("scratchpad_delete", { id });
    await save("scratchpad_restore", { id });
    await save("scratchpad_submit_form", { note: id, answers: { what: long } });

    for (const [name, answer] of answers) {
      const text = JSON.stringify(answer);
      expect([name, text.includes(line)]).toEqual([name, false]);
      expect([name, text.length < 250 ? "short" : text.length]).toEqual([name, "short"]);
    }
    // The next change starts from what the last one answered, without reading the note.
    const [, last] = answers.find(([name]) => name === "scratchpad_restore")!;
    const { updated_at } = last as Note;
    const again = await call("scratchpad_append", { id, text: "end", if_match: updated_at });
    expect(again).toEqual({ id, title: "Longest", updated_at: expect.any(String) });
  });

  test("a rename that many notes link to names some of them, and says how many more", async () => {
    const { id } = (await call("scratchpad_create", { title: "Hub" })) as Note;
    // Through the API, as a person types them: MCP stores a link by id, and a rename leaves it be.
    const api = apiOn(server.url);
    const link = (n: number, to: string) =>
      api("POST", "/api/notes", { title: `Spoke ${n}`, body: `See [[${to}]]` });
    const rename = (title: string) =>
      call("scratchpad_update", { id, title, update_links: true }) as Promise<{
        updated_links: { id: string }[];
        left_out?: { notes: number; next: string };
      }>;
    for (let n = 1; n <= UPDATED_LINKS_SHOWN; n++) await link(n, "Hub");
    const all = await rename("Hub 2");
    expect(all.updated_links).toHaveLength(UPDATED_LINKS_SHOWN);
    expect(all).not.toHaveProperty("left_out");

    await link(UPDATED_LINKS_SHOWN + 1, "Hub 2");
    const cut = await rename("Hub 3");
    expect(cut.updated_links).toHaveLength(UPDATED_LINKS_SHOWN);
    expect(cut.left_out).toEqual({ notes: 1, next: expect.stringContaining("scratchpad_links") });
    // Only the answer is cut: the note it doesn't name has its link rewritten too.
    const { backlinks } = (await call("scratchpad_links", { id })) as { backlinks: Note[] };
    expect(backlinks).toHaveLength(UPDATED_LINKS_SHOWN + 1);
  });

  test("a rename whose links weren't rewritten says that it was saved, and how to fix them", async () => {
    const { id } = (await call("scratchpad_create", { body: "# Before" })) as Note;
    // Someone saves the note between the rename and the rewriting of its links.
    const between = Bun.serve({
      port: 0,
      fetch: async (req) => {
        const { pathname, search } = new URL(req.url);
        if (pathname.endsWith("/links/rename"))
          await call("scratchpad_append", { id, text: "someone else's" });
        return fetch(new URL(pathname + search, server.url), {
          method: req.method,
          headers: req.headers,
          ...(req.method !== "GET" && { body: await req.text() }),
        });
      },
    });
    try {
      const raced = Handlers.pipe(
        Layer.provide(Client.layerWith({ url: between.url.origin, author: "tester" })),
      );
      const failure = await Effect.runPromise(
        Effect.gen(function* () {
          const handlers = yield* Notes;
          return yield* handlers
            .handle("scratchpad_update", { id, title: "After", update_links: true })
            .pipe(Effect.flatMap(Stream.runCollect), Effect.flip);
        }).pipe(Effect.provide(raced)),
      );
      expect(failure.message).toContain('saved as "After"');
      expect(failure.message).toContain("[[Before]]");
      expect(failure.message).toContain("scratchpad_replace");
      expect(failure.message).not.toContain("if_match");
      expect(failure.message).not.toContain("If-Match");
    } finally {
      await between.stop(true);
    }
    expect((await call("scratchpad_get", { id })) as Note).toMatchObject({ title: "After" });
  });

  test("a long note comes whole from a server too old to give its sections", async () => {
    const body = "a line\n".repeat(3000);
    const { id } = (await call("scratchpad_create", { body })) as Note;
    using older = Bun.serve({
      port: 0,
      fetch: (req) => {
        const { pathname } = new URL(req.url);
        return pathname.endsWith("/outline")
          ? Response.json({ error: "notFound", message: "No such endpoint" }, { status: 404 })
          : fetch(new URL(pathname, server.url), { headers: req.headers });
      },
    });
    const behind = Handlers.pipe(
      Layer.provide(Client.layerWith({ url: older.url.origin, author: "tester" })),
    );
    const [answer] = await Effect.runPromise(
      Effect.gen(function* () {
        const handlers = yield* Notes;
        return yield* handlers
          .handle("scratchpad_get", { id })
          .pipe(Effect.flatMap(Stream.runCollect));
      }).pipe(Effect.provide(behind)),
    );
    expect(answer?.result).toMatchObject({ id, body });
  });

  test("submit_form turns answers into a note under the form's note, or names each wrong field", async () => {
    const form = [
      "```pad-form",
      'tags = ["transaction"]',
      'title = "what"',
      "",
      "[[field]]",
      'name = "what"',
      'type = "text"',
      "required = true",
      "",
      "[[field]]",
      'name = "amount"',
      'type = "money"',
      "required = true",
      "",
      "[[field]]",
      'name = "memo"',
      'type = "long"',
      "```",
    ].join("\n");
    const page = (await call("scratchpad_create", { title: "Budget", body: form })) as Note;

    const refused = (await call("scratchpad_submit_form", {
      note: page.id,
      answers: { what: "Lunch", amount: "12" },
    })) as { ok: boolean; errors: { field: string }[] };
    expect(refused.ok).toBe(false);
    expect(refused.errors.map((e) => e.field)).toEqual(["amount"]);

    const done = (await call("scratchpad_submit_form", {
      note: page.id,
      answers: { what: "Lunch", amount: "BRL-12.50", memo: "with Ana" },
    })) as { ok: boolean; note: Note };
    expect(done.ok).toBe(true);
    expect(await call("scratchpad_get", { id: done.note.id })).toMatchObject({
      title: "Lunch",
      parent_id: page.id,
      tags: ["transaction", "amount:brl-12.50"],
      body: "**memo:** with Ana",
      author: "tester",
    });
  });

  test("docs tool finds pages by their words and answers one by name", async () => {
    const { pages } = (await call("scratchpad_docs", { query: "overdue" })) as {
      pages: { name: string }[];
    };
    expect(pages.map((page) => page.name)).toContain("search");
    expect(await call("scratchpad_docs", { page: "search", lang: "pt-BR" })).toMatchObject({
      title: "Busca",
      advanced: expect.stringContaining("#due<today"),
    });
  });

  test("try tool runs a block and a search on the samples it is given", async () => {
    const run = await call("scratchpad_try", {
      body: '```pad-stat\nlabel = "Open"\nquery = "#todo"\n```',
      query: "#done",
      notes: [
        { title: "Call Ana", tags: ["todo"] },
        { title: "Buy milk", tags: ["done"] },
      ],
    });
    expect(run).toMatchObject({
      found: [{ title: "Buy milk", tags: ["done"] }],
      note: { stats: [{ label: "Open", count: 1 }] },
      problems: [],
    });
  });

  test("components tool lists what each component is for, and answers one's rules, fields and examples by name", async () => {
    const index = (await call("scratchpad_components")) as { components: unknown[] };
    expect(index.components).toEqual(
      COMPONENT_DOCS.map(({ name, summary }) => ({ name, summary })),
    );
    expect(await call("scratchpad_components", { name: "pad-stat" })).toEqual({
      ...componentsCatalog(),
      components: COMPONENT_DOCS.filter(({ name }) => name === "pad-stat"),
    });
  });

  test("every tool answers what its schema declares, and nothing else", async () => {
    const form =
      '```pad-form\ntitle = "what"\n[[field]]\nname = "what"\ntype = "text"\nrequired = true\n```';
    const { id } = (await call("scratchpad_create", {
      body: `# Whole\n${form}\n[[Nobody]]`,
      tags: ["whole:1", "amount:brl10"],
    })) as Note;
    const child = (await call("scratchpad_create", {
      body: `- [ ] a [[${id}]]`,
      tags: ["kind:template", "every:monthly", "next:2999-01-01"],
      parent_id: id,
    })) as Note;
    await call("scratchpad_append", { id, text: "more" });
    await call("scratchpad_replace", { id, edits: [{ old: "more", new: "less" }] });
    await call("scratchpad_update", { id, tags: ["whole:2"], title: "Wh", update_links: true });
    await call("scratchpad_get", { id });
    const long = (await call("scratchpad_create", {
      body: `# Long\n## A\n${"a line\n".repeat(3000)}## B`,
    })) as Note;
    await call("scratchpad_get", { id: long.id });
    await call("scratchpad_get", { id: long.id, section: "A" });
    await call("scratchpad_get", { id: long.id, lines: "1" });
    await call("scratchpad_links", { id });
    await call("scratchpad_files", { note: id });
    await call("scratchpad_search", { parent: id, formula: ["x = 1", "y = usd 2"] });
    await call("scratchpad_count", { query: "autor:bob" });
    await call("scratchpad_totals", { total: ["N = count()"], group: "whole:" });
    await call("scratchpad_property_history", { id, name: "whole" });
    const { revisions } = (await call("scratchpad_history", { id })) as Revisions;
    await call("scratchpad_revision", { id, rev: revisions[0]!.id });
    await call("scratchpad_diff", { id, since: "2000-01-01T00:00:00Z" });
    await call("scratchpad_diff", { id });
    await call("scratchpad_restore_revision", { id, rev: revisions.at(-1)!.id });
    await call("scratchpad_pin", { id });
    await call("scratchpad_pins");
    await call("scratchpad_unpin", { id });
    await call("scratchpad_submit_form", { note: id, answers: { what: "Milk" } });
    await call("scratchpad_submit_form", { note: id, answers: {} });
    await call("scratchpad_recurring");
    await call("scratchpad_onboarding");
    await call("scratchpad_starter_notes", { lang: "pt-BR" });
    await call("scratchpad_templates");
    await call("scratchpad_spaces");
    await call("scratchpad_tags");
    await call("scratchpad_properties");
    await call("scratchpad_components");
    await call("scratchpad_components", { name: "pad-form" });
    await call("scratchpad_docs");
    await call("scratchpad_docs", { page: "search" });
    await call("scratchpad_try", { body: form, query: "#a" });
    await call("scratchpad_share_preview", { id });
    await call("scratchpad_share", { id, links: true });
    await call("scratchpad_shares");
    await call("scratchpad_renew_share", { id });
    await call("scratchpad_unshare", { id });
    await call("scratchpad_save_view", { name: "Whole", query: "autor:bob", layout: "board" });
    await call("scratchpad_update_view", { name: "Whole", options: { sort: { by: "title" } } });
    await call("scratchpad_duplicate_view", { name: "Whole" });
    await call("scratchpad_views");
    await call("scratchpad_delete_view", { name: "Whole" });
    await call("scratchpad_delete", { id: child.id });
    await call("scratchpad_trash");
    await call("scratchpad_restore_view", { name: "Whole" });
    await call("scratchpad_restore", { id: child.id });
    await call("scratchpad_activity");
    expect([...called].toSorted()).toEqual((Object.keys(ANSWERS) as ToolName[]).toSorted());

    // The hint is what lets an agent call a tool without asking, so it is held to what was sent.
    const sent = (readonly: boolean) =>
      Object.values(Notes.tools)
        .filter(({ annotations }) => Context.get(annotations, Tool.Readonly) === readonly)
        .map(({ name }) => ({
          name,
          methods: server.logs
            .filter((l) => l.message === "request" && l.annotations["operation"] === name)
            .map((l) => l.annotations["method"]),
        }));
    // Told by its name, or a log that stopped saying the method would pass for reads.
    expect(sent(false).filter(({ methods }) => methods.every((m) => m === "GET"))).toEqual([]);
    expect(
      sent(true).filter(({ methods }) => !methods.length || methods.some((m) => m !== "GET")),
    ).toEqual([
      // Its samples are too long for an address, and the server stores nothing of them.
      { name: "scratchpad_try", methods: expect.arrayContaining(["POST"]) },
    ]);
  });
});
