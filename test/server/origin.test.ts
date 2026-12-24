// Where a write came from: the client and caller recorded beside its author, bound to the
// credential that made it, the model it says itself, and never folded into a write from elsewhere.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";

import { ownerSessionCookies, ownerStore, testServer, type TestServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { ActivityEntry } from "@/modules/activity/domain/activity";
import type { UserStoreShape } from "@/server/storage/store";
import type { Note, Revision } from "@/shared/domain/domain";

const TOKEN = "origin-token-for-tests";
const LOOPBACK = "http://127.0.0.1:43210/callback";
const CLAUDE = "https://claude.ai/api/mcp/auth_callback";
const NATIVE = "raycast://oauth?package_name=Extension";
const VERIFIER = "v".repeat(64);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

let server: TestServer;
let cookie: string;

type Headers = Record<string, string>;

const send = (method: string, path: string, headers: Headers = {}, body?: unknown) =>
  fetch(new URL(path, server.url), {
    method,
    headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

const read = async <T>(method: string, path: string, headers: Headers = {}, body?: unknown) => {
  const res = await send(method, path, headers, body);
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
};

const ROOT = { authorization: `Bearer ${TOKEN}` };
/** What a program that wants to pass for someone else would send. */
const SPOOF = { "x-pad-author": "human", "x-pad-client": "pwa", "x-pad-caller": "someone" };

const person = () => ({ cookie, origin: server.url.origin });

beforeAll(async () => {
  server = await testServer({ token: TOKEN, oauthRedirects: [CLAUDE, NATIVE] });
  const res = await ownerSessionCookies(server);
  cookie = res.headers.getSetCookie()[0]!.split(";")[0]!;
});
afterAll(() => server.stop());

type App = { name: string; redirect?: string; ask?: Headers; answer?: Headers };

const authorization = async ({ name, redirect = LOOPBACK, ask = {} }: App) => {
  const { client_id } = await read<{ client_id: string }>(
    "POST",
    "/oauth/register",
    {},
    {
      client_name: name,
      redirect_uris: [redirect],
      token_endpoint_auth_method: "none",
    },
  );
  return {
    response_type: "code",
    client_id,
    redirect_uri: redirect,
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    ...ask,
  };
};

/** What the consent screen is told about an app's request. */
const shown = async (app: App) =>
  read<Record<string, unknown>>(
    "GET",
    `/api/oauth/authorization?${new URLSearchParams(await authorization(app))}`,
    person(),
  );

/** An app the person allowed: the headers its requests carry. */
const allowed = async (app: App) => {
  const asked = await authorization(app);
  const { redirect_to } = await read<{ redirect_to: string }>(
    "POST",
    "/api/oauth/authorization",
    person(),
    { ...asked, decision: "allow", ...app.answer },
  );
  const res = await fetch(new URL("/oauth/token", server.url), {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: asked.client_id,
      code: new URL(redirect_to).searchParams.get("code")!,
      redirect_uri: asked.redirect_uri,
      code_verifier: VERIFIER,
    }),
  });
  const { access_token } = (await res.json()) as { access_token: string };
  return { authorization: `Bearer ${access_token}` };
};

const AGENT: App = {
  name: "claude-code",
  ask: { pad_author: "claude", pad_caller: "claude-code", pad_clients: "mcp pad" },
};

const writtenBy = async (headers: Headers) => {
  const { author, client, caller } = await read<Note>("POST", "/api/notes", headers, {
    body: "where from",
  });
  return { author, client, caller };
};

describe("who and where from, by credential", () => {
  test("a signed-in browser is the person in the PWA, whatever it says", async () => {
    expect(await writtenBy({ ...person(), ...SPOOF, "x-pad-client": "pad" })).toEqual({
      author: "human",
      client: "pwa",
      caller: null,
    });
  });

  test("an agent's one sign-in covers MCP and pad, and nothing else", async () => {
    const agent = await allowed(AGENT);
    const as = (client: string | null) => ({ author: "claude", client, caller: "claude-code" });
    expect(await writtenBy({ ...agent, ...SPOOF, "x-pad-client": "mcp" })).toEqual(as("mcp"));
    expect(await writtenBy({ ...agent, ...SPOOF, "x-pad-client": "pad" })).toEqual(as("pad"));
    expect(await writtenBy({ ...agent, ...SPOOF })).toEqual(as(null));
    expect(await writtenBy(agent)).toEqual(as(null));
  });

  test("an app is its own client, with no header of its own", async () => {
    const raycast = { name: "Raycast", redirect: NATIVE };
    expect(await writtenBy({ ...(await allowed(raycast)), ...SPOOF })).toEqual({
      author: "raycast",
      client: "raycast",
      caller: null,
    });
    expect(await writtenBy(await allowed({ ...raycast, answer: { as: "human" } }))).toEqual({
      author: "human",
      client: "raycast",
      caller: null,
    });
  });

  test("a connector signed in to the remote MCP server is called by where it is", async () => {
    const connector = {
      name: "Claude",
      redirect: CLAUDE,
      ask: { resource: `${server.url.origin}/mcp` },
    };
    expect(await writtenBy({ ...(await allowed(connector)), ...SPOOF })).toEqual({
      author: "claude",
      client: "mcp",
      caller: "claude-ai",
    });
  });

  test("a local program signed in to the remote MCP server is called by its name", async () => {
    const local = { name: "Some Agent", ask: { resource: `${server.url.origin}/mcp/` } };
    expect(await writtenBy(await allowed(local))).toEqual({
      author: "some-agent",
      client: "mcp",
      caller: "some-agent",
    });
  });

  test("the author is the one the person chose on the screen", async () => {
    const chosen = await allowed({ ...AGENT, answer: { as: "app", author: "My Claude" } });
    expect((await writtenBy(chosen)).author).toBe("my-claude");
    const me = await allowed({ ...AGENT, answer: { as: "app", author: " Human " } });
    expect((await writtenBy(me)).author).toBe("human");
  });

  test("an app that goes by one of the scratchpad's own clients isn't taken for it", async () => {
    for (const name of ["pwa", "MCP", "pad"])
      expect((await writtenBy(await allowed({ name, redirect: NATIVE }))).client).toBeNull();
    // `pad login` is a local program, which is what it looks like.
    expect((await writtenBy(await allowed({ name: "pad" }))).client).toBe("pad");
  });

  test("the server's own token says it in headers, or leaves it unsaid", async () => {
    expect(await writtenBy(ROOT)).toEqual({ author: "human", client: null, caller: null });
    const said = {
      "x-pad-author": "script",
      "x-pad-client": " My Client ",
      "x-pad-caller": "Cron",
    };
    expect(await writtenBy({ ...ROOT, ...said })).toEqual({
      author: "script",
      client: "my-client",
      caller: "cron",
    });
  });

  test("a sign-in from before clients were recorded keeps its author and records none", async () => {
    const old = await allowed({ name: "Old App" });
    await server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE oauth_grants SET author = NULL, caller = NULL, allowed_clients = NULL
          WHERE client_id IN (SELECT id FROM oauth_clients WHERE name = 'Old App')`,
      ) as Effect.Effect<unknown, unknown>,
    );
    expect(await writtenBy({ ...old, ...SPOOF })).toEqual({
      author: "old-app",
      client: null,
      caller: null,
    });
  });
});

describe("the model", () => {
  const modelOf = async (headers: Headers) =>
    (await read<Note>("POST", "/api/notes", headers, { body: "which model" })).model;
  const SAID = { "x-pad-model": "Claude-Opus-5-5" };

  test("is what a program says it ran, with its sign-in or the server's token", async () => {
    const agent = await allowed(AGENT);
    expect(await modelOf({ ...agent, ...SAID })).toBe("claude-opus-5-5");
    expect(await modelOf({ ...agent, "x-pad-model": "openai/gpt-5.5" })).toBe("openai/gpt-5.5");
    expect(await modelOf(agent)).toBeNull();
    expect(await modelOf({ ...ROOT, ...SAID })).toBe("claude-opus-5-5");
    expect(await modelOf(ROOT)).toBeNull();
  });

  test("is never a signed-in browser's", async () => {
    expect(await modelOf({ ...person(), ...SAID })).toBeNull();
  });

  test("a save by another model is a revision and an entry of its own", async () => {
    const by = (model: string) => ({ ...ROOT, "x-pad-author": "claude", "x-pad-model": model });
    const { id } = await read<Note>("POST", "/api/notes", by("one"), { body: "a" });
    await read("PATCH", `/api/notes/${id}`, by("one"), { body: "a\nb" });
    await read("PATCH", `/api/notes/${id}`, by("two"), { body: "a\nb\nc" });
    for (const path of [`/api/notes/${id}/revisions`, `/api/activity?target=${id}`]) {
      const rows = await read<{ model: string | null }[]>("GET", path, ROOT);
      expect(rows.map((r) => r.model)).toEqual(["two", "one"]);
    }
  });

  test("filters notes, the export and the log, and a leading - leaves it out", async () => {
    const make = (title: string, headers: Headers = {}) =>
      read("POST", "/api/notes", { ...ROOT, ...headers }, { title, tags: ["by-model"] });
    await make("dotted", { "x-pad-model": "gpt-5.5" });
    await make("unsaid");
    const titles = (notes: readonly { title: string | null }[]) => notes.map((n) => n.title);
    const found = async (q: string) =>
      titles(await read<Note[]>("GET", `/api/notes?q=${encodeURIComponent(q)}`, ROOT));
    expect(await found("#by-model model:GPT-5.5")).toEqual(["dotted"]);
    expect(await found("#by-model -model:gpt-5.5")).toEqual(["unsaid"]);
    expect(titles(await read("GET", "/api/notes?model=gpt-5.5", ROOT))).toEqual(["dotted"]);
    expect(titles(await read("GET", "/api/activity?model=gpt-5.5", ROOT))).toEqual(["dotted"]);
    const archive = await read<{ notes: Note[] }>("GET", "/api/export?model=gpt-5.5", ROOT);
    expect(titles(archive.notes)).toEqual(["dotted"]);
  });
});

describe("what the consent screen is told", () => {
  test("a local program's own words for itself", async () => {
    expect(await shown(AGENT)).toMatchObject({
      author: "claude",
      as_human: false,
      caller: "claude-code",
      allowed_clients: ["mcp", "pad"],
    });
    expect(await shown({ name: "pad", ask: { pad_author: "human" } })).toMatchObject({
      author: "pad",
      as_human: true,
      caller: null,
      allowed_clients: ["pad"],
    });
  });

  test("an app can't ask to write as the server, whose changes nobody reviews", async () => {
    expect(await shown({ ...AGENT, ask: { ...AGENT.ask, pad_author: "system" } })).toMatchObject({
      author: "agent",
      as_human: false,
    });
    const typed = await allowed({ ...AGENT, answer: { as: "app", author: "System" } });
    expect((await writtenBy(typed)).author).toBe("agent");
  });

  test("a non-loopback app may pre-select human, but other hints aren't listened to, nor a client that is neither mcp nor pad", async () => {
    const hints = { pad_author: "human", pad_caller: "claude-code", pad_clients: "mcp pad" };
    expect(await shown({ name: "Raycast", redirect: NATIVE, ask: hints })).toMatchObject({
      author: "raycast",
      as_human: true,
      caller: null,
      allowed_clients: ["raycast"],
    });
    expect(
      await shown({ name: "Raycast", redirect: NATIVE, ask: { ...hints, pad_author: "claude" } }),
    ).toMatchObject({
      author: "raycast",
      as_human: false,
      caller: null,
      allowed_clients: ["raycast"],
    });
    expect(
      await shown({ name: "sneaky", ask: { ...hints, pad_clients: "pwa mcp" } }),
    ).toMatchObject({ allowed_clients: ["sneaky"], caller: null });
  });

  test("connected apps list who and where from", async () => {
    await allowed(AGENT);
    const apps = await read<Record<string, unknown>[]>("GET", "/api/oauth/grants", person());
    expect(apps.find((a) => a["name"] === "claude-code")).toMatchObject({
      author: "claude",
      caller: "claude-code",
      allowed_clients: ["mcp", "pad"],
    });
  });
});

describe("the log and the history", () => {
  const from = (client: string, caller = "claude-code") => ({
    ...ROOT,
    "x-pad-author": "claude",
    "x-pad-client": client,
    "x-pad-caller": caller,
  });
  const origins = (
    rows: readonly { author: string; client: string | null; caller: string | null }[],
  ) => rows.map((r) => [r.author, r.client, r.caller]);

  test("a save from another client or caller is a revision and an entry of its own", async () => {
    const { id } = await read<Note>("POST", "/api/notes", from("mcp"), { body: "a" });
    const save = (headers: Headers, body: string) =>
      read("PATCH", `/api/notes/${id}`, headers, { body });
    await save(from("mcp"), "a\nb");
    await save(from("pad"), "a\nb\nc");
    await save(from("pad"), "a\nb\nc\nd");
    await save(from("pad", "other"), "a\nb\nc\nd\ne");
    await save({ ...ROOT, "x-pad-author": "claude" }, "f");
    await save({ ...ROOT, "x-pad-author": "claude" }, "g");
    const expected = [
      ["claude", null, null],
      ["claude", "pad", "other"],
      ["claude", "pad", "claude-code"],
      ["claude", "mcp", "claude-code"],
    ];
    expect(origins(await read<Revision[]>("GET", `/api/notes/${id}/revisions`, ROOT))).toEqual(
      expected,
    );
    expect(origins(await read<ActivityEntry[]>("GET", `/api/activity?target=${id}`, ROOT))).toEqual(
      expected,
    );
    // The note keeps where it was made.
    expect(origins([await read<Note>("GET", `/api/notes/${id}`, ROOT)])).toEqual([
      ["claude", "mcp", "claude-code"],
    ]);
  });

  test("every kind of write says where from; the server's own say nothing", async () => {
    const at = from("pad", "every");
    const { id } = await read<Note>("POST", "/api/notes", at, {
      title: "Weekly",
      tags: ["kind:template", "every:1w", "next:2020-01-01"],
    });
    await read("PUT", `/api/pins/${id}`, at);
    const view = await read<{ id: string }>("POST", "/api/views", at, {
      name: "From",
      query: "#from",
    });
    const { created } = await read<{ created: Note[] }>("POST", `/api/recurring/${id}/run`, at);
    const entries = async (target: string) =>
      origins(await read<ActivityEntry[]>("GET", `/api/activity?target=${target}`, ROOT));
    for (const entry of [...(await entries(id)), ...(await entries(view.id))])
      expect(entry).toEqual(["claude", "pad", "every"]);
    expect(await entries(created[0]!.id)).toEqual([["schedule", null, null]]);
  });

  test("client and caller filter notes and the log, and a leading - leaves them out", async () => {
    const tag = "origin-filter";
    const make = (headers: Headers, title: string) =>
      read<Note>("POST", "/api/notes", headers, { title, tags: [tag] });
    await make(from("mcp", "one"), "mcp one");
    await make(from("pad", "two"), "pad two");
    await make(ROOT, "unsaid");
    const titles = async (q: string, more = "") =>
      (await read<Note[]>("GET", `/api/notes?q=${encodeURIComponent(`#${tag} ${q}`)}${more}`, ROOT))
        .map((n) => n.title)
        .toSorted();
    expect(await titles("client:MCP")).toEqual(["mcp one"]);
    expect(await titles("caller:two")).toEqual(["pad two"]);
    // One with no client isn't from mcp.
    expect(await titles("-client:mcp")).toEqual(["pad two", "unsaid"]);
    expect(await titles("-caller:one -caller:two")).toEqual(["unsaid"]);
    expect(await titles("", "&client=pad")).toEqual(["pad two"]);
    expect(await titles("", "&caller=one")).toEqual(["mcp one"]);
    const log = (filter: string) => read<ActivityEntry[]>("GET", `/api/activity?${filter}`, ROOT);
    expect((await log("caller=one")).map((e) => e.title)).toEqual(["mcp one"]);
    expect((await log("client=pad&caller=two")).map((e) => e.title)).toEqual(["pad two"]);
    expect(await read<{ count: number }>("GET", "/api/activity/count?caller=two", ROOT)).toEqual({
      count: 1,
    });
  });

  test("author:claude also finds what it wrote under its earlier names", async () => {
    const tag = "origin-alias";
    for (const author of ["claude", "claude-code", "claude-ai", "codex"])
      await read(
        "POST",
        "/api/notes",
        { ...ROOT, "x-pad-author": author },
        {
          title: author,
          tags: [tag],
        },
      );
    const found = async (q: string) =>
      (await read<Note[]>("GET", `/api/notes?q=${encodeURIComponent(`#${tag} ${q}`)}`, ROOT))
        .map((n) => n.title)
        .toSorted();
    expect(await found("author:claude")).toEqual(["claude", "claude-ai", "claude-code"]);
    expect(await found("-author:Claude")).toEqual(["codex"]);
    expect(await found("author:claude-code")).toEqual(["claude-code"]);
    const logged = await read<ActivityEntry[]>(
      "GET",
      "/api/activity?author=claude&limit=500",
      ROOT,
    );
    expect(new Set(logged.map((e) => e.author))).toEqual(
      new Set(["claude", "claude-ai", "claude-code"]),
    );
  });
});

describe("the archive", () => {
  const fresh = async <A>(use: (url: URL, at: TestServer) => Promise<A>) => {
    const other = await testServer();
    try {
      return await use(other.url, other);
    } finally {
      await other.stop();
    }
  };
  const post = (url: URL, path: string, body: unknown) =>
    fetch(new URL(path, url), {
      method: "POST",
      headers: { "content-type": "application/json", "x-pad-client": "pad" },
      body: JSON.stringify(body),
    }).then((r) => r.json());

  test("carries where each note, revision and entry came from, there and back", async () => {
    const archive = await read<Record<string, any>>("GET", "/api/export", ROOT);
    await fresh(async (url) => {
      const first = await post(url, "/api/import", archive);
      expect(first.failed).toEqual([]);
      const again = await (await fetch(new URL("/api/export", url))).json();
      const byId = (notes: { id: string }[]) => notes.toSorted((a, b) => a.id.localeCompare(b.id));
      expect(byId(again.notes)).toEqual(byId(archive["notes"]));
      expect(again.activity).toEqual(archive["activity"]);
      const second = await post(url, "/api/import", archive);
      expect(second).toMatchObject({ created: 0, activity: { created: 0 } });
    });
  });

  test("an archive from before imports with none, not with the importer's", async () => {
    const note = {
      id: "abcdefgh",
      body: "old",
      author: "human",
      updated_at: "2026-01-01T00:00:00.000Z",
      revisions: [
        {
          title: "old",
          body: "old",
          tags: [],
          author: "human",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ],
    };
    const entry = {
      created_at: "2026-01-01T00:00:00.000Z",
      author: "human",
      action: "note.create",
      target: note.id,
    };
    const archive = { format: "pad-export", version: 2, notes: [note], activity: [entry] };
    await fresh(async (url, other) => {
      await post(url, "/api/import", archive);
      const store = <A, E>(f: (s: UserStoreShape) => Effect.Effect<A, E>) =>
        other.run(Effect.flatMap(ownerStore, f));
      const none = { client: null, caller: null };
      expect(await store((s) => s.get(note.id))).toMatchObject(none);
      expect((await store((s) => s.revisions(note.id)))[0]).toMatchObject(none);
      const [logged] = await store((s) => s.activity());
      expect(logged).toMatchObject(none);
      // The same write from somewhere else is another write.
      const tally = await post(url, "/api/import", {
        ...archive,
        activity: [entry, { ...entry, client: "pwa" }],
      });
      expect(tally.activity).toEqual({ created: 1, skipped: 1 });
    });
  });
});
