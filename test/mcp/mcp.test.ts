import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";

import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { memoryBucket, ROOT, spawnEnv, type TestServer, testServer } from "@test/support";
import * as Tool from "effect/ai/Tool";

import { APART, NEEDED } from "@/mcp/apart";
import { Notes } from "@/mcp/tools";
import { COMPONENT_NAMES } from "@/modules/blocks/domain/components";

// The MCP server as Claude Code runs it: a child process on stdio, driven by the reference SDK
// client, in front of a real API server.
let server: TestServer;
let mcp: McpClient;

/** A client that calls itself `name`, on a server process of its own. */
const connect = async (name: string, env: Record<string, string> = {}) => {
  const client = new McpClient({ name, version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: "bun",
      args: [join(ROOT, "src", "mcp.ts")],
      env: spawnEnv({
        PAD_URL: server.url.origin,
        PAD_TOKEN: "",
        XDG_CONFIG_HOME: "/nonexistent",
        ...env,
      }),
    }),
  );
  return client;
};

beforeAll(async () => {
  server = await testServer({ bucket: memoryBucket().bucket });
  mcp = await connect("claude-code");
});

afterAll(async () => {
  await mcp.close();
  await server.stop();
});

type Text = { content: { type: string; text: string }[]; isError?: boolean };
const callWith = async (client: McpClient, name: string, args: Record<string, unknown>) => {
  const result = (await client.callTool({ name, arguments: args })) as Text;
  const text = result.content[0]?.text ?? "";
  return {
    isError: result.isError ?? false,
    text,
    data: result.isError ? null : JSON.parse(text),
    failure: result.isError ? JSON.parse(result.content[1]!.text) : null,
  };
};
const call = (name: string, args: Record<string, unknown>) => callWith(mcp, name, args);
/** The note as it is now: a change answers only what the next call needs. */
const read = async (id: string) => (await call("scratchpad_get", { id })).data;

/** The first shape of `problems` in an answer's schema. */
const problemsIn = (schema: unknown): unknown => {
  let found: unknown;
  JSON.stringify(schema, (key, value) => {
    if (key === "problems") found ??= value;
    return value;
  });
  return found;
};

describe("MCP server", () => {
  test("names the tool on its requests, and tells the server nothing else of the call", async () => {
    const since = server.logs.length;
    await call("scratchpad_tags", {});
    expect(server.logs.slice(since).map((l) => [l.message, l.annotations["operation"]])).toEqual([
      ["request", "scratchpad_tags"],
    ]);
  });

  test("tells the agent what the scratchpad is for", () => {
    expect(mcp.getInstructions()).toContain(server.url.origin);
    expect(mcp.getInstructions()).toContain("your client's own name");
    expect(mcp.getInstructions()).toContain("`author:agent`");
    expect(mcp.getInstructions()).not.toContain("claude-code");
  });

  test("suggests no tag for references: which tags mean what is the person's to say", async () => {
    expect(mcp.getInstructions()).not.toMatch(/reference/i);
    expect(JSON.stringify(await mcp.listTools())).not.toMatch(/reference/i);
  });

  test("lists every tool with its hints", async () => {
    const { tools } = await mcp.listTools();
    expect(tools.map((t) => t.name).toSorted()).toEqual(
      [
        "scratchpad_activity",
        "scratchpad_append",
        "scratchpad_components",
        "scratchpad_docs",
        "scratchpad_try",
        "scratchpad_create",
        "scratchpad_delete",
        "scratchpad_delete_view",
        "scratchpad_diff",
        "scratchpad_files",
        "scratchpad_get",
        "scratchpad_history",
        "scratchpad_links",
        "scratchpad_pin",
        "scratchpad_pins",
        "scratchpad_properties",
        "scratchpad_property_history",
        "scratchpad_renew_share",
        "scratchpad_replace",
        "scratchpad_restore",
        "scratchpad_restore_revision",
        "scratchpad_restore_view",
        "scratchpad_revision",
        "scratchpad_save_view",
        "scratchpad_search",
        "scratchpad_count",
        "scratchpad_share",
        "scratchpad_share_preview",
        "scratchpad_shares",
        "scratchpad_spaces",
        "scratchpad_onboarding",
        "scratchpad_starter_notes",
        "scratchpad_recurring",
        "scratchpad_templates",
        "scratchpad_submit_form",
        "scratchpad_tags",
        "scratchpad_totals",
        "scratchpad_trash",
        "scratchpad_unpin",
        "scratchpad_unshare",
        "scratchpad_update",
        "scratchpad_update_view",
        "scratchpad_duplicate_view",
        "scratchpad_views",
      ].toSorted(),
    );
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(byName["scratchpad_search"]?.annotations).toMatchObject({
      title: "Search scratchpad",
      readOnlyHint: true,
    });
    expect(byName["scratchpad_delete"]?.annotations?.destructiveHint).toBe(true);
    expect(byName["scratchpad_delete"]?.description).toContain("scratchpad_links");
    expect(byName["scratchpad_links"]?.annotations?.readOnlyHint).toBe(true);
    expect(byName["scratchpad_count"]?.annotations?.readOnlyHint).toBe(true);
    expect(byName["scratchpad_spaces"]?.annotations?.readOnlyHint).toBe(true);
    expect(byName["scratchpad_templates"]?.annotations?.readOnlyHint).toBe(true);
    expect(byName["scratchpad_recurring"]?.annotations?.readOnlyHint).toBe(true);
    expect(byName["scratchpad_components"]?.annotations?.readOnlyHint).toBe(true);
    for (const name of COMPONENT_NAMES)
      expect(byName["scratchpad_components"]?.description).toContain(name);
    expect(byName["scratchpad_search"]?.inputSchema.properties).toHaveProperty("query");
  });

  test("every tool says all its hints, and only what needs a warning gives one", async () => {
    const { tools } = await mcp.listTools();
    const hints = (t: (typeof tools)[number]) => {
      const { readOnlyHint, destructiveHint, idempotentHint, openWorldHint } = t.annotations ?? {};
      return { readOnlyHint, destructiveHint, idempotentHint, openWorldHint };
    };
    const reads = tools.filter((t) => t.annotations?.readOnlyHint);
    for (const t of reads)
      expect([t.name, hints(t)]).toEqual([
        t.name,
        { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      ]);
    const named = (hint: "destructiveHint" | "idempotentHint" | "openWorldHint", is: boolean) =>
      tools
        .filter((t) => !reads.includes(t) && t.annotations?.[hint] === is)
        .map((t) => t.name.replace("scratchpad_", ""))
        .toSorted();
    expect(named("destructiveHint", true)).toEqual([
      "delete",
      "delete_view",
      "renew_share",
      "replace",
      "restore_revision",
      "unpin",
      "unshare",
      "update",
      "update_view",
    ]);
    // Calling again makes another, or changes what the first call left.
    expect(named("idempotentHint", false)).toEqual([
      "append",
      "create",
      "duplicate_view",
      "renew_share",
      "replace",
      "submit_form",
    ]);
    expect(named("openWorldHint", true)).toEqual(["renew_share", "share", "unshare"]);
    // The protocol fills in a hint nobody chose, so what was said is read before it.
    for (const { name, annotations } of Object.values(Notes.tools))
      for (const hint of [Tool.Readonly, Tool.Destructive, Tool.Idempotent, Tool.OpenWorld])
        expect([name, hint.key, annotations.mapUnsafe.has(hint.key)]).toEqual([
          name,
          hint.key,
          true,
        ]);
  });

  test("the shapes of the answers are small, since some agents' programs give them to the model", async () => {
    const { tools } = await mcp.listTools();
    for (const { name, outputSchema } of tools) {
      const shape = JSON.stringify(outputSchema);
      expect(shape.length, name).toBeLessThan(4000);
      // Every answer may have `problems`, so each word of its shape is paid for once a tool.
      const problems = JSON.stringify(problemsIn(outputSchema));
      expect(problems.length, name).toBeLessThan(350);
      // Some messages leave these out, and without them the agent guesses the right name.
      for (const field of ["field", "accepted", "suggestion"])
        expect(problems, name).toContain(`"${field}":`);
      // Said or not, an object takes a field that a newer server adds; closed, the program refuses it.
      expect(shape, name).not.toContain('additionalProperties":true');
      expect(shape, name).not.toContain('additionalProperties":false');
    }
  });

  test("writes are attributed to the client's own name and found again by search", async () => {
    const created = await call("scratchpad_create", { body: "# MCP note\nhello", tags: ["mcp"] });
    expect(await read(created.data.id)).toMatchObject({
      title: "MCP note",
      author: "claude-code",
      tags: ["mcp"],
    });
    await call("scratchpad_append", { id: created.data.id, text: "- [ ] more" });

    const found = await call("scratchpad_search", { query: "hello" });
    expect(found.data.notes).toHaveLength(1);
    expect(found.data.notes[0]).toMatchObject({
      id: created.data.id,
      progress: { done: 0, total: 1 },
    });
    expect(found.data.notes[0].body).toBeUndefined();

    // Every page of what a search finds, counted: the same search, as a number.
    expect((await call("scratchpad_count", { query: "hello" })).data).toEqual({ count: 1 });
    expect((await call("scratchpad_count", { tags: ["mcp", "reference"] })).data).toEqual({
      count: 0,
    });

    const history = await call("scratchpad_history", { id: created.data.id });
    expect(history.data.revisions.map((r: { author: string }) => r.author)).toEqual([
      "claude-code",
    ]);
  });

  test("replace edits a note's body in place, all or none, and if_match guards it", async () => {
    const { data: n } = await call("scratchpad_create", { body: "# Log\n- [ ] one\n- [ ] two" });
    const done = await call("scratchpad_replace", {
      id: n.id,
      edits: [
        { old: "- [ ] one", new: "- [x] one" },
        { old: "two", new: "2", replace_all: true },
      ],
      if_match: n.updated_at,
    });
    expect((await read(n.id)).body).toBe("# Log\n- [x] one\n- [ ] 2");

    const missing = await call("scratchpad_replace", {
      id: n.id,
      edits: [{ old: "three", new: "3" }],
    });
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain("edits[0]");
    const twice = await call("scratchpad_replace", {
      id: n.id,
      edits: [{ old: "- [", new: "* [" }],
    });
    expect([twice.isError, twice.text]).toEqual([true, expect.stringContaining("2 times")]);
    // The version it was based on is gone: refused, quoted or not.
    for (const if_match of [n.updated_at, `"${n.updated_at}"`]) {
      const stale = await call("scratchpad_replace", {
        id: n.id,
        edits: [{ old: "Log", new: "Journal" }],
        if_match,
      });
      expect([stale.isError, stale.text]).toEqual([true, expect.stringContaining("changed")]);
    }
    const stale = await call("scratchpad_update", {
      id: n.id,
      body: "lost",
      if_match: n.updated_at,
    });
    expect(stale.isError).toBe(true);
    const ok = await call("scratchpad_update", {
      id: n.id,
      body: "kept",
      if_match: done.data.updated_at,
    });
    expect((await read(n.id)).body).toBe("kept");

    const staleAppend = await call("scratchpad_append", {
      id: n.id,
      text: "missed",
      if_match: n.updated_at,
    });
    expect([staleAppend.isError, staleAppend.text]).toEqual([
      true,
      expect.stringContaining("changed"),
    ]);
    const appended = await call("scratchpad_append", {
      id: n.id,
      text: "added",
      if_match: ok.data.updated_at,
    });
    expect((await read(n.id)).body).toBe("kept\nadded");

    const staleDelete = await call("scratchpad_delete", { id: n.id, if_match: n.updated_at });
    expect([staleDelete.isError, staleDelete.text]).toEqual([
      true,
      expect.stringContaining("changed"),
    ]);
    const deleted = await call("scratchpad_delete", {
      id: n.id,
      if_match: appended.data.updated_at,
    });
    expect(deleted.data).toMatchObject({ deleted: n.id });
  });

  test("another client writes under its own name, normalized", async () => {
    const codex = await connect("Codex CLI");
    try {
      const created = await callWith(codex, "scratchpad_create", { body: "# From Codex" });
      expect((await read(created.data.id)).author).toBe("codex-cli");
      await callWith(codex, "scratchpad_append", {
        id: created.data.id,
        text: "more",
      });
      const { revisions } = (await call("scratchpad_history", { id: created.data.id })).data;
      expect(revisions.map((r: { author: string }) => r.author)).toEqual(["codex-cli"]);
    } finally {
      await codex.close();
    }
  });

  test("PAD_AUTHOR, when set, wins over the client's name", async () => {
    const ops = await connect("Codex CLI", { PAD_AUTHOR: "ops-bot" });
    try {
      const created = await callWith(ops, "scratchpad_create", { body: "# From ops" });
      expect((await read(created.data.id)).author).toBe("ops-bot");
    } finally {
      await ops.close();
    }
  });

  test("every write says it came through the MCP server, and from which program", async () => {
    const codex = await connect("Codex CLI");
    try {
      const { data } = await callWith(codex, "scratchpad_create", { body: "# From Codex" });
      expect(await read(data.id)).toMatchObject({
        author: "codex-cli",
        client: "mcp",
        caller: "codex-cli",
      });
      const found = await callWith(codex, "scratchpad_search", {
        query: "Codex client:mcp",
        caller: "codex-cli",
      });
      expect(found.data.notes).toContainEqual(
        expect.objectContaining({ id: data.id, client: "mcp", caller: "codex-cli" }),
      );
    } finally {
      await codex.close();
    }
  });

  test("a change says its model when the call does, and only that change", async () => {
    const model = "claude-opus-5-5";
    const said = await call("scratchpad_create", { body: "# By a model", model });
    expect((await read(said.data.id)).model).toBe(model);
    const unsaid = await call("scratchpad_create", { body: "# By who knows" });
    expect((await read(unsaid.data.id)).model ?? null).toBeNull();
    await call("scratchpad_append", { id: unsaid.data.id, text: "more", model: "gpt-5.5" });
    const history = await call("scratchpad_history", { id: unsaid.data.id });
    expect(history.data.revisions[0].model).toBe("gpt-5.5");
    // On a search it is a filter.
    const found = await call("scratchpad_search", { model });
    expect(found.data.notes.map((n: { id: string }) => n.id)).toEqual([said.data.id]);
  });

  test("a tool told its model has nothing to say of it", async () => {
    const model = "claude-opus-5-5";
    const { id } = (await call("scratchpad_create", { body: "# Told", model })).data;
    const [first] = (await call("scratchpad_history", { id })).data.revisions;
    const calls: [name: string, args: Record<string, unknown>][] = [
      ["scratchpad_create", { body: "# Told too" }],
      ["scratchpad_update", { id, tags: ["told"] }],
      ["scratchpad_append", { id, text: "more" }],
      ["scratchpad_replace", { id, edits: [{ old: "more", new: "less" }] }],
      ["scratchpad_restore_revision", { id, rev: first.id }],
      ["scratchpad_save_view", { name: "Told", query: "#told" }],
      ["scratchpad_update_view", { name: "Told", query: "#told -#log" }],
      ["scratchpad_duplicate_view", { name: "Told", new_name: "Told again" }],
      ["scratchpad_share", { id }],
      ["scratchpad_renew_share", { id }],
    ];
    const told = [];
    for (const [name, args] of calls) {
      const { isError, text, data } = await call(name, { ...args, model });
      if (isError || data.problems?.length) told.push([name, isError ? text : data.problems]);
    }
    expect(told).toEqual([]);
  });

  test("every tool that changes something takes a model, and none that reads writes one", async () => {
    const { tools } = await mcp.listTools();
    const takes = (t: (typeof tools)[number]) => "model" in (t.inputSchema.properties ?? {});
    const reads = tools.filter((t) => t.annotations?.readOnlyHint);
    expect(tools.filter((t) => !reads.includes(t) && !takes(t)).map((t) => t.name)).toEqual([]);
    expect(
      reads
        .filter(takes)
        .map((t) => t.name)
        .toSorted(),
    ).toEqual(["scratchpad_activity", "scratchpad_count", "scratchpad_search"]);
  });

  test("files a note under a page and finds it by the page", async () => {
    const page = await call("scratchpad_create", { body: "# MCP project" });
    const sub = await call("scratchpad_create", { body: "under it", parent_id: page.data.id });
    expect((await read(sub.data.id)).parent_id).toBe(page.data.id);
    const found = await call("scratchpad_search", { parent: page.data.id });
    expect(found.data.notes.map((n: { id: string }) => n.id)).toEqual([sub.data.id]);
    const top = await call("scratchpad_search", { query: "MCP project", parent: "none" });
    expect(top.data.notes[0]).toMatchObject({ id: page.data.id, subpages: 1 });
    // Only the pages, listed and counted: the page, not the note under it.
    const pages = await call("scratchpad_search", { query: "MCP", pages: true });
    expect(pages.data.notes.map((n: { id: string }) => n.id)).toEqual([page.data.id]);
    expect((await call("scratchpad_count", { query: "MCP", pages: true })).data).toEqual({
      count: 1,
    });
  });

  test("saves a view with its layout, and lists it", async () => {
    const saved = await call("scratchpad_save_view", {
      name: "MCP table",
      query: "#mcp",
      layout: "table",
    });
    expect(saved.data).toMatchObject({ name: "MCP table", layout: "table", options: {} });
    const views = await call("scratchpad_views", {});
    expect(views.data.views.map((v: { name: string }) => v.name)).toContain("MCP table");
    const unknown = await call("scratchpad_save_view", { name: "x", query: "x", layout: "nope" });
    expect(unknown.isError).toBe(true);
  });

  test("sets a view's layout options, merged as the app merges them", async () => {
    const groupBy = { by: "prefix", prefix: "status:", columns: ["todo", "done"] };
    const saved = await call("scratchpad_save_view", {
      name: "MCP board",
      query: "#mcp",
      layout: "board",
      options: { groupBy },
    });
    expect(saved.data).toMatchObject({ layout: "board", options: { groupBy } });

    const hidden = await call("scratchpad_update_view", {
      name: "mcp board",
      options: { groupBy: { hideNone: true }, sort: { by: "title" } },
    });
    expect(hidden.data).toMatchObject({
      name: "MCP board",
      query: "#mcp",
      layout: "board",
      options: { groupBy: { ...groupBy, hideNone: true }, sort: { by: "title" } },
    });
    const edited = await call("scratchpad_update_view", {
      name: "MCP board",
      new_name: "MCP sorted",
      query: "#mcp -#done",
      layout: "table",
      options: { sort: null },
    });
    expect(edited.data).toMatchObject({
      name: "MCP sorted",
      query: "#mcp -#done",
      layout: "table",
      options: { groupBy: { ...groupBy, hideNone: true } },
    });
    expect(edited.data.options).not.toHaveProperty("sort");
    // A new grouping replaces the old: its columns and hideNone don't carry over.
    const regrouped = await call("scratchpad_update_view", {
      name: "MCP sorted",
      options: { groupBy: { by: "tags", tags: ["urgent"] } },
    });
    expect(regrouped.data.options).toEqual({ groupBy: { by: "tags", tags: ["urgent"] } });

    const bad = await call("scratchpad_update_view", {
      name: "MCP sorted",
      options: { groupBy: { by: "assignee" } },
    });
    expect([bad.isError, bad.text]).toEqual([true, expect.stringContaining("options")]);
    const missing = await call("scratchpad_update_view", { name: "nope", layout: "list" });
    expect([missing.isError, missing.text]).toEqual([true, expect.stringContaining("nope")]);

    const device = await call("scratchpad_update_view", { name: "MCP sorted", layout: null });
    expect(device.data.layout).toBeNull();
  });

  test("duplicates a view under a free name, or the one given", async () => {
    await call("scratchpad_save_view", { name: "MCP dup", query: "#dup", layout: "grid" });
    const copy = await call("scratchpad_duplicate_view", { name: "mcp dup" });
    expect(copy.data).toMatchObject({ name: "MCP dup copy", query: "#dup", layout: "grid" });
    const named = await call("scratchpad_duplicate_view", {
      name: "MCP dup",
      new_name: "MCP dup 2",
    });
    expect(named.data.name).toBe("MCP dup 2");
    const taken = await call("scratchpad_duplicate_view", { name: "MCP dup", new_name: "mcp dup" });
    expect([taken.isError, taken.text]).toEqual([true, expect.stringContaining("already exists")]);
    expect((await call("scratchpad_duplicate_view", { name: "nope" })).isError).toBe(true);
  });

  test("shares a note only as asked, lists it, and revokes it", async () => {
    const note = await call("scratchpad_create", { body: "# MCP shared\nfor a friend" });
    const shared = await call("scratchpad_share", { id: note.data.id });
    expect(shared.data.share).toMatchObject({ note_id: note.data.id, via: null });
    expect(shared.data.share.url).toBe(`${server.url.origin}${shared.data.share.path}`);
    const list = await call("scratchpad_shares", {});
    expect(list.data.shares.map((s: { note_id: string }) => s.note_id)).toContain(note.data.id);
    const renewed = await call("scratchpad_renew_share", { id: note.data.id });
    expect(renewed.data.note_id).toBe(note.data.id);
    expect(renewed.data.token).not.toBe(shared.data.share.token);
    const standard = await call("scratchpad_share", { id: note.data.id, address: "standard" });
    expect(standard.data.share).toMatchObject({ address: "standard", token: renewed.data.token });
    const back = await call("scratchpad_renew_share", { id: note.data.id, address: "private" });
    expect(back.data.address).toBe("private");
    const hub = await call("scratchpad_create", { body: `# Hub\nSee [[${note.data.id}]]` });
    expect((await call("scratchpad_unshare", { id: note.data.id })).data).toEqual({
      unshared: note.data.id,
    });
    await call("scratchpad_share", { id: hub.data.id, links: true });
    const only = await call("scratchpad_unshare", { id: hub.data.id, only_along: true });
    expect(only.data).toEqual({ unshared_along: hub.data.id });
    const left = (await call("scratchpad_shares", {})).data.shares as { note_id: string }[];
    expect(left.map((s) => s.note_id)).toContain(hub.data.id);
    expect(left.map((s) => s.note_id)).not.toContain(note.data.id);
    await call("scratchpad_unshare", { id: hub.data.id });
    const { tools } = await mcp.listTools();
    const share = tools.find((t) => t.name === "scratchpad_share");
    expect(share?.description).toContain("Only do this when the user asks");
    expect(tools.find((t) => t.name === "scratchpad_shares")?.annotations?.readOnlyHint).toBe(true);
  });

  test("lists tags with counts, and pins, lists and unpins notes", async () => {
    const note = await call("scratchpad_create", {
      body: "# Pinned MCP\nsome body",
      tags: ["mcp-pin-tag"],
    });
    const tags = await call("scratchpad_tags", {});
    expect(tags.data.tags).toContainEqual({ tag: "mcp-pin-tag", count: 1 });

    expect((await call("scratchpad_pin", { id: note.data.id })).data).toEqual({
      pinned: note.data.id,
    });
    const pinned = await call("scratchpad_pins", {});
    expect(pinned.data.notes).toContainEqual(
      expect.objectContaining({ id: note.data.id, title: "Pinned MCP" }),
    );
    expect(pinned.data.notes[0].body).toBeUndefined();
    expect((await call("scratchpad_unpin", { id: note.data.id })).data).toEqual({
      unpinned: note.data.id,
    });
    expect(
      ((await call("scratchpad_pins", {})).data.notes as { id: string }[]).map((n) => n.id),
    ).not.toContain(note.data.id);

    const { tools } = await mcp.listTools();
    expect(tools.find((t) => t.name === "scratchpad_tags")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "scratchpad_pins")?.annotations?.readOnlyHint).toBe(true);
    for (const name of ["scratchpad_pin", "scratchpad_unpin"])
      expect(tools.find((t) => t.name === name)?.description).toContain(
        "Only do this when the user asks",
      );
  });

  test("previews what sharing a note will expose without sharing it", async () => {
    const linked = await call("scratchpad_create", { body: "# Linked target\nsecret" });
    const parent = await call("scratchpad_create", {
      body: `# Hub note\nSee [[${linked.data.id}]]`,
    });
    const preview = await call("scratchpad_share_preview", { id: parent.data.id });
    expect(preview.data).toMatchObject({
      share: null,
      embedded: [],
      linked: [{ id: linked.data.id, title: "Linked target", shared: false }],
    });
    expect(preview.data.text_hidden).toEqual([]);
    const hidden = await call("scratchpad_create", {
      body: '```pad-stat\nquery = "#a"\n    ```\n\nText',
    });
    expect(
      (await call("scratchpad_share_preview", { id: hidden.data.id })).data.text_hidden,
    ).toMatchObject([{ id: hidden.data.id }]);
    // Previewing must not create any share link.
    const shares = (await call("scratchpad_shares", {})).data.shares as { note_id: string }[];
    expect(shares.map((s) => s.note_id)).not.toContain(parent.data.id);

    const { tools } = await mcp.listTools();
    expect(
      tools.find((t) => t.name === "scratchpad_share_preview")?.annotations?.readOnlyHint,
    ).toBe(true);
  });

  test("reads a past revision whole and restores it, keeping its page and honoring if_match", async () => {
    const parent = await call("scratchpad_create", { body: "# Folder" });
    const created = await call("scratchpad_create", {
      title: "First title",
      body: "First body",
      tags: ["v1", "reference"],
      parent_id: parent.data.id,
    });
    // Write as a second agent so a new revision is recorded immediately.
    const other = await connect("codex-cli");
    try {
      const updated = await callWith(other, "scratchpad_update", {
        id: created.data.id,
        title: "Second title",
        body: "Second body",
        tags: ["v2"],
      });
      const history = (await call("scratchpad_history", { id: created.data.id })).data
        .revisions as {
        id: number;
      }[];
      expect(history.length).toBe(2);
      const firstRevId = history[1]!.id;

      const rev = await call("scratchpad_revision", { id: created.data.id, rev: firstRevId });
      expect(rev.data).toMatchObject({
        id: firstRevId,
        note_id: created.data.id,
        title: "First title",
        body: "First body",
        tags: ["v1", "reference"],
      });

      const stale = await call("scratchpad_restore_revision", {
        id: created.data.id,
        rev: firstRevId,
        if_match: created.data.updated_at,
      });
      expect(stale.isError).toBe(true);

      const restored = await call("scratchpad_restore_revision", {
        id: created.data.id,
        rev: firstRevId,
        if_match: updated.data.updated_at,
      });
      expect(restored.data).toMatchObject({ id: created.data.id, title: "First title" });
      expect(await read(created.data.id)).toMatchObject({
        title: "First title",
        body: "First body",
        tags: ["v1", "reference"],
        parent_id: parent.data.id,
      });
    } finally {
      await other.close();
    }
    const { tools } = await mcp.listTools();
    expect(tools.find((t) => t.name === "scratchpad_revision")?.annotations?.readOnlyHint).toBe(
      true,
    );
    expect(tools.find((t) => t.name === "scratchpad_restore_revision")?.description).toContain(
      "Only do this when the user asks",
    );
  });

  test("deletes go to the trash, are restored from there, and are marked destructive", async () => {
    const note = await call("scratchpad_create", { body: "# MCP trash\nbye" });
    expect((await call("scratchpad_delete", { id: note.data.id })).data).toEqual({
      deleted: note.data.id,
      restorable_for_days: 30,
    });
    expect((await call("scratchpad_get", { id: note.data.id })).isError).toBe(true);
    await call("scratchpad_save_view", { name: "MCP gone", query: "#gone", layout: "board" });
    expect((await call("scratchpad_delete_view", { name: "mcp gone" })).data.deleted).toBe(
      "MCP gone",
    );
    const taken = await call("scratchpad_save_view", { name: "MCP gone", query: "x" });
    expect([taken.isError, taken.text]).toEqual([true, expect.stringContaining("the trash")]);

    const trash = (await call("scratchpad_trash", {})).data;
    expect(trash.notes.map((n: { id: string }) => n.id)).toContain(note.data.id);
    expect(trash.views.map((v: { name: string }) => v.name)).toContain("MCP gone");

    const back = await call("scratchpad_restore", { id: note.data.id });
    expect(back.data).toMatchObject({ id: note.data.id, title: "MCP trash" });
    expect((await read(note.data.id)).body).toBe("# MCP trash\nbye");
    const view = await call("scratchpad_restore_view", { name: "MCP gone" });
    expect(view.data).toMatchObject({ name: "MCP gone", query: "#gone", layout: "board" });
    expect((await call("scratchpad_restore_view", { name: "MCP gone" })).isError).toBe(true);

    const { tools } = await mcp.listTools();
    for (const name of ["scratchpad_delete", "scratchpad_delete_view"]) {
      const tool = tools.find((t) => t.name === name);
      expect([name, tool?.annotations?.destructiveHint]).toEqual([name, true]);
      expect(tool?.description).toContain("Only do this when the user asks");
    }
    expect(tools.find((t) => t.name === "scratchpad_trash")?.annotations?.readOnlyHint).toBe(true);
  });

  test("lists activity log entries with filters and readOnlyHint", async () => {
    const note = await call("scratchpad_create", { body: "# Activity MCP" });
    await call("scratchpad_pin", { id: note.data.id });

    const byTarget = await call("scratchpad_activity", { target: note.data.id, author: "agent" });
    expect(byTarget.isError).toBe(false);
    // One session: the same grouping as `pad activity` and the PWA (activity/domain/activity.ts).
    const [session] = byTarget.data.sessions;
    expect(byTarget.data.sessions).toHaveLength(1);
    expect(session.author).toBe("claude-code");
    expect(session.entries).toMatchObject([
      { action: "note.pin", title: "Activity MCP", reviewed_at: null },
      { action: "note.create", title: "Activity MCP", reviewed_at: null },
    ]);

    const reviewed = await call("scratchpad_activity", { target: note.data.id, reviewed: true });
    expect(reviewed.data).toEqual({ sessions: [] });

    const { tools } = await mcp.listTools();
    expect(tools.find((t) => t.name === "scratchpad_activity")?.annotations?.readOnlyHint).toBe(
      true,
    );
  });

  test("lists backlinks and outgoing links with scratchpad_links (read-only)", async () => {
    const target = await call("scratchpad_create", { body: "# Links MCP target" });
    const source = await call("scratchpad_create", {
      body: "# Links MCP source\nSee [[Links MCP target|the target]] and [[Not created yet]]",
    });
    const referrer = await call("scratchpad_create", {
      body: `# Links MCP referrer\nLinks to [[${source.data.id}]]`,
    });

    const result = await call("scratchpad_links", { id: source.data.id });
    expect(result.isError).toBe(false);
    expect(result.data.backlinks).toHaveLength(1);
    expect(result.data.backlinks[0]).toMatchObject({
      id: referrer.data.id,
      title: "Links MCP referrer",
    });
    expect(result.data.backlinks[0].body).toBeUndefined();
    expect(result.data.links).toEqual([
      {
        // Written through MCP, so stored by id.
        target: target.data.id,
        text: "the target",
        note: { id: target.data.id, title: "Links MCP target" },
      },
      { target: "Not created yet", text: "Not created yet", note: null },
    ]);

    const missing = await call("scratchpad_links", { id: "no-such-note" });
    expect([missing.isError, missing.text]).toEqual([
      true,
      expect.stringContaining('"no-such-note"'),
    ]);
  });

  test("scratchpad_files tells what a note's files are (read-only)", async () => {
    const id = "mcp-file-1";
    const sent = await fetch(new URL(`/api/files?name=Plan.txt&id=${id}`, server.url), {
      method: "POST",
      body: "the plan",
    });
    expect(sent.status).toBe(201);
    const note = await call("scratchpad_create", { body: `See [Plan](/api/files/${id})` });
    const bare = await call("scratchpad_create", { body: "No files" });
    const listed = await call("scratchpad_files", { note: note.data.id });
    expect(listed.isError).toBe(false);
    expect(listed.data.files).toMatchObject([
      { id, name: "Plan.txt", type: "text/plain", bytes: 8 },
    ]);
    expect((await call("scratchpad_files", { note: bare.data.id })).data.files).toEqual([]);
    expect((await call("scratchpad_files", {})).data.files).toHaveLength(1);
    expect((await call("scratchpad_files", { note: "no-such-note" })).text).toContain(
      'No note has the id "no-such-note"',
    );
  });

  test("scratchpad_update with update_links rewrites links after a title change", async () => {
    const target = await call("scratchpad_create", { body: "# Rename target\nhello" });
    // Typed by hand, outside MCP, so stored as written: only those need rewriting on a rename.
    const linker = (await (
      await fetch(new URL("/api/notes", server.url), {
        method: "POST",
        headers: { "content-type": "application/json", "x-pad-author": "human" },
        body: JSON.stringify({
          body: "# Rename linker\nSee [[Rename target]] and [[Rename target|alias]].",
        }),
      })
    ).json()) as { id: string };
    // Linked through MCP: stored by id, so a rename leaves it alone.
    const byId = await call("scratchpad_create", {
      body: "# Linked by id\nSee [[Rename target]].",
    });
    expect((await read(byId.data.id)).body).toBe(
      `# Linked by id\nSee [[${target.data.id}|Rename target]].`,
    );

    const renamed = await call("scratchpad_update", {
      id: target.data.id,
      title: "Renamed target",
      update_links: true,
    });
    expect(renamed.isError).toBe(false);
    expect(renamed.data).toMatchObject({
      id: target.data.id,
      title: "Renamed target",
      updated_links: [{ id: linker.id, title: "Rename linker" }],
    });

    const updatedLinker = await call("scratchpad_get", { id: linker.id });
    expect(updatedLinker.data.body).toBe(
      "# Rename linker\nSee [[Renamed target]] and [[Renamed target|alias]].",
    );
    const revs = await call("scratchpad_history", { id: linker.id });
    expect(revs.data.revisions).toHaveLength(2);
    expect(revs.data.revisions[0].author).toBe("claude-code");
  });

  test("a long note answers its sections, then the one asked for, and whole only when asked", async () => {
    const month = (name: string) => `## ${name}\n${"One more line of the log.\n".repeat(1300)}`;
    const body = `# Log\nintro\n${month("May")}${month("June")}end`;
    const { id } = (await call("scratchpad_create", { body })).data;

    const outline = await call("scratchpad_get", { id });
    expect(outline.text.length).toBeLessThan(1500);
    expect(outline.data).not.toHaveProperty("body");
    expect(outline.data).toMatchObject({
      id,
      sections: [{ name: "Log" }, { name: "May", from_line: 3 }, { name: "June" }],
      left_out: { chars: body.length, next: expect.stringContaining("`section`") },
    });

    const lines = await call("scratchpad_get", { id, lines: "1-2" });
    expect(lines.data).toMatchObject({ part: "# Log\nintro", updated_at: outline.data.updated_at });
    expect(lines.data).not.toHaveProperty("left_out");

    // Cut at what one answer may cost, and read to its end from what each answer says.
    let june = "";
    let next: { from_char?: number } = {};
    do {
      const { data, text } = await call("scratchpad_get", { id, section: "June", ...next });
      expect(text.length).toBeLessThan(18_000);
      expect(data).not.toHaveProperty("body");
      june += data.part;
      if (data.left_out) expect(data.left_out.next).toContain(`${data.left_out.from_char}`);
      next = { from_char: data.left_out?.from_char };
    } while (next.from_char);
    expect(june).toBe(`${month("June")}end`);

    expect((await call("scratchpad_get", { id, full: true })).data.body).toBe(body);
    const both = await call("scratchpad_get", { id, full: true, section: "June" });
    expect([both.isError, both.failure.error]).toEqual([true, "invalidParam"]);
    for (const args of [{ section: "" }, { lines: "" }, { from_char: 0 }])
      expect((await call("scratchpad_get", { id, ...args })).failure.error).toBe(
        "invalidArguments",
      );
    const missing = await call("scratchpad_get", { id, section: "July" });
    expect(missing.failure.error).toBe("sectionNotFound");
    expect(missing.text).toContain("scratchpad_get");
    expect(missing.text).not.toContain("/api/");

    const { notes } = (await call("scratchpad_search", { query: '"line of the log"' })).data;
    expect(notes).toMatchObject([{ id, chars: body.length }]);
  });

  test("a long note without headings is told by its lines, even one of a single line", async () => {
    const { id } = (await call("scratchpad_create", { title: "Dump", body: "x".repeat(40_000) }))
      .data;
    expect((await call("scratchpad_get", { id })).data).toMatchObject({ sections: [], lines: 1 });
    const { part, left_out } = (await call("scratchpad_get", { id, lines: "1" })).data;
    expect(part.length + left_out.chars).toBe(40_000);
  });

  test("a note that isn't there is told with the id that was wrong and the tool that finds it", async () => {
    const asked: [name: string, args: Record<string, unknown>, next: string][] = [
      ["scratchpad_get", { id: "no-such-note" }, "scratchpad_search"],
      ["scratchpad_append", { id: "no-such-note", text: "x" }, "scratchpad_search"],
      ["scratchpad_submit_form", { note: "no-such-note", answers: {} }, "scratchpad_search"],
      ["scratchpad_restore", { id: "no-such-note" }, "scratchpad_trash"],
    ];
    for (const [name, args, next] of asked) {
      const { isError, text, failure } = await call(name, args);
      expect([name, isError, failure.error]).toEqual([name, true, "noteNotFound"]);
      expect(text).toContain('"no-such-note"');
      expect(text).toContain(next);
      expect(text).toMatch(/\(request [\w-]+\)$/);
      expect(failure.message).toContain(next);
    }
  });

  test("a component or a page that isn't there is told with the name that was wrong and the tool that lists them", async () => {
    const asked: [name: string, args: Record<string, unknown>, code: string][] = [
      ["scratchpad_components", { name: "pad-stats" }, "componentNotFound"],
      ["scratchpad_docs", { page: "pad-stats" }, "docsPageNotFound"],
    ];
    for (const [name, args, code] of asked) {
      const { isError, text, failure } = await call(name, args);
      expect([name, isError, failure.error]).toEqual([name, true, code]);
      expect(text).toContain('"pad-stats"');
      expect(text).toContain(name);
      expect(text).not.toContain("/api/");
    }
  });

  test("a note that changed meanwhile is told with the tool's own argument and what to do next", async () => {
    const { id, updated_at } = (await call("scratchpad_create", { body: "# Raced" })).data;
    await call("scratchpad_append", { id, text: "someone else's" });
    const stale = { id, if_match: updated_at };
    for (const [name, args] of [
      ["scratchpad_append", { ...stale, text: "x" }],
      ["scratchpad_update", { ...stale, body: "x" }],
      ["scratchpad_replace", { ...stale, edits: [{ old: "Raced", new: "x" }] }],
      ["scratchpad_delete", stale],
    ] as const) {
      const { isError, text, failure } = await call(name, args);
      expect([name, isError, failure.error]).toEqual([name, true, "noteChanged"]);
      expect(text).toContain("`if_match`");
      expect(text).toContain("scratchpad_get");
      expect(text).not.toContain("If-Match");
    }
    expect((await read(id)).body).toBe("# Raced\nsomeone else's");
  });

  test("invalid arguments are refused before reaching the API", async () => {
    const since = server.logs.length;
    const bad = await call("scratchpad_replace", {
      edits: [{ old: 3, new: "x" }],
      idd: "x",
    });
    expect(bad.isError).toBe(true);
    expect(bad.failure).toMatchObject({
      error: "invalidArguments",
      message: bad.text,
      problems: [
        { code: "requestInvalid", field: "id" },
        { code: "requestInvalid", field: "edits[0].old" },
        { code: "requestUnknown", field: "idd", suggestion: "id" },
      ],
    });
    expect(server.logs).toHaveLength(since);
  });

  test("an argument the tool doesn't take is told beside the answer, not dropped in silence", async () => {
    const found = await call("scratchpad_search", { tagz: ["mcp"], query: "autor:bob" });
    expect(found.data.problems).toMatchObject([
      { code: "searchOperator", suggestion: "author:bob" },
      { code: "requestUnknown", field: "tagz", suggestion: "tags" },
    ]);
    const inside = await call("scratchpad_try", {
      query: "a",
      notes: [{ title: "A", tag: ["b"] }],
    });
    expect(inside.data.problems).toMatchObject([
      { code: "requestUnknown", field: "notes[0].tag", suggestion: "tags" },
    ]);
    const missing = await call("scratchpad_get", { id: "no-such-note", rev: 1 });
    expect(missing.failure).toMatchObject({
      error: "noteNotFound",
      problems: [{ code: "requestUnknown", field: "rev" }],
    });
  });

  test("each argument that may be left out says which others it can't go with, if any", async () => {
    const { tools } = await mcp.listTools();
    const optional = tools.flatMap(
      ({ name, inputSchema: { properties, required }, annotations }) => {
        const names = Object.keys(properties ?? {}).filter(
          (arg) => !required?.includes(arg) && (annotations?.readOnlyHint || arg !== "model"),
        );
        return names.length > 1 ? [[name, names.toSorted()]] : [];
      },
    );
    const declared = Object.entries(APART).map(([name, apart]) => [
      name,
      Object.keys(apart).toSorted(),
    ]);
    expect(Object.fromEntries(declared), "Say it in src/mcp/apart.ts").toEqual(
      Object.fromEntries(optional),
    );
    for (const [name, apart] of Object.entries(APART))
      for (const [arg, others] of Object.entries(apart))
        for (const other of others) {
          expect(Object.keys(apart), `${name}: ${arg}`).toContain(other);
          expect(other, `${name}: ${arg}`).not.toBe(arg);
        }
  });

  test("arguments that can't go together are told in the description, and refused by name", async () => {
    // One value for each argument that can't go with another.
    const values: Record<string, unknown> = {
      id: "any",
      link: "May",
      section: "May",
      lines: "1-2",
      from_char: 1,
      full: true,
      since: "2026-01-01T00:00:00Z",
      from: 1,
      query: "tags",
      page: "search",
    };
    const { tools } = await mcp.listTools();
    const pairs = Object.entries(APART).flatMap(([name, apart]) =>
      Object.entries(apart).flatMap(([arg, others]) =>
        others.map((other) => [name, arg, other] as const),
      ),
    );
    expect(pairs.length).toBeGreaterThan(0);
    const since = server.logs.length;
    for (const [name, arg, other] of pairs) {
      const { description } = tools.find((t) => t.name === name)!;
      const said = description!.slice(description!.indexOf(`\`${arg}\` can't go with `));
      expect(said, `${name}: ${arg}`).toContain(`\`${other}\``);
      expect(said, `${name}: ${arg}`).toStartWith(`\`${arg}\``);
      expect([arg, other].filter((a) => values[a] === undefined)).toEqual([]);
      const both = await call(name, { id: "any", [arg]: values[arg], [other]: values[other] });
      expect(both.failure?.error, `${name}: ${arg} with ${other}`).toBe("invalidParam");
      expect(both.text).toContain(`\`${arg}\``);
      expect(both.text).toContain(`\`${other}\``);
    }
    expect(server.logs).toHaveLength(since);
    const { id } = (await call("scratchpad_create", { body: "# Short\ntext" })).data;
    expect((await call("scratchpad_get", { id, full: false, lines: "2" })).data.part).toBe("text");
  });

  test("arguments of which one is needed are told in the description, and a call with none is refused by name", async () => {
    const { tools } = await mcp.listTools();
    const since = server.logs.length;
    for (const [name, needed] of Object.entries(NEEDED)) {
      const said = `Give ${needed.map((arg) => `\`${arg}\``).join(" or ")}.`;
      expect(tools.find((t) => t.name === name)!.description).toContain(said);
      const none = await call(name, {});
      expect(none.failure).toMatchObject({ error: "invalidArguments", message: said });
    }
    expect(server.logs).toHaveLength(since);
  });

  test("`link` reads the note a [[link]] opens, whole or in part, and says when it names none", async () => {
    const { id } = (await call("scratchpad_create", { title: "→ ???", body: "# One\ntext" })).data;
    expect((await call("scratchpad_get", { link: "→ ???" })).data).toMatchObject({ id });
    expect((await call("scratchpad_get", { link: id, lines: "2" })).data.part).toBe("text");
    const none = await call("scratchpad_get", { link: "Nobody's title" });
    expect(none.failure.error).toBe("noteNotFound");
    expect(none.text).toContain('"Nobody\'s title"');
    expect(none.text).toContain("scratchpad_search");
  });

  // `pad mcp` is updated apart from the server, so a number of the server's may be wrong here.
  test("a description has no number the server decides: the answer or the refusal gives it", async () => {
    const { tools } = await mcp.listTools();
    const numbers: Record<string, string[]> = {};
    for (const { name, description = "", inputSchema } of tools) {
      const told = [description];
      JSON.stringify(inputSchema, (key, value) => {
        if (key === "description" && typeof value === "string") told.push(value);
        return value;
      });
      const found = told.flatMap(
        (text) => text.replaceAll(/`[^`]*`|'[^']*'/g, "").match(/\b\d[\d.,:TZ-]*\b/g) ?? [],
      );
      if (found.length) numbers[name] = found;
    }
    expect(
      numbers,
      "Allowed: what an argument takes, or what the tool itself does. Not how long or how many the server keeps",
    ).toEqual({
      scratchpad_activity: ["30", "20"],
      scratchpad_count: ["0"],
      scratchpad_create: ["8-64", "2026-03-02T09:30:00-03:00"],
      scratchpad_get: ["16000", "16000", "1"],
      scratchpad_history: ["20"],
      scratchpad_property_history: ["20"],
      scratchpad_search: ["0", "20", "100", "100"],
      scratchpad_try: ["50", "20", "50000"],
      scratchpad_update: ["20"],
    });
  });

  test("a failure carries the API's own code and details, for a program to branch on", async () => {
    const total = "Spent = sun(amount)";
    const bad = await call("scratchpad_totals", { total: [total] });
    expect(bad.failure).toMatchObject({
      error: "invalidFormula",
      message: expect.stringContaining('"sun"'),
      rule: "formulaFunction",
      position: total.indexOf("sun"),
      formula: total,
      request_id: expect.any(String),
    });
  });

  test("exits promptly when stdin closes instead of hanging until SIGTERM", async () => {
    const client = await connect("Closing client");
    const started = performance.now();
    await client.close();
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  // Nobody is left to read the answer, and an agent that restarts would leave a process behind.
  test("exits promptly when its client goes while a call waits for the server", async () => {
    const asked = Promise.withResolvers<void>();
    const silent = Bun.serve({
      port: 0,
      fetch: () => {
        asked.resolve();
        return new Promise<Response>(() => {});
      },
    });
    try {
      const client = await connect("Leaving client", { PAD_URL: silent.url.origin });
      const pending = client.callTool({ name: "scratchpad_tags", arguments: {} }).catch(() => {});
      await asked.promise;
      const started = performance.now();
      await client.close();
      expect(performance.now() - started).toBeLessThan(1_000);
      await pending;
    } finally {
      await silent.stop(true);
    }
  });
});
