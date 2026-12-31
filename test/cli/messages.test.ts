// What `pad` says when something is missing, wrong or cut: the words that tell what to do next.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { finished } from "@test/cli/support";
import { apiOn, ROOT, spawnEnv, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";

import { Client } from "@/client/client";
import { ClientConfig } from "@/config/client";
import { SCOPES } from "@/modules/access/domain/scopes";
import { LIST_LIMIT, LIST_MOST } from "@/modules/search/domain/search-filters";

const TOKEN = "whole-account-token";
const NOTES = LIST_LIMIT + 3;
const dir = mkdtempSync(join(tmpdir(), "pad-messages-"));
let server: TestServer;

beforeAll(async () => {
  server = await testServer({ token: TOKEN });
  const api = apiOn(server.url, "human", TOKEN);
  for (let i = 0; i < NOTES; i++)
    await api("POST", "/api/notes", { body: `Note ${i}`, tags: i < 2 ? ["few"] : [] });
});
afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

const pad = (args: string[], more: Record<string, string> = {}) =>
  finished(
    Bun.spawn([process.execPath, join(ROOT, "src/cli.ts"), ...args], {
      cwd: dir,
      env: spawnEnv({
        PAD_URL: server.url.origin,
        PAD_TOKEN: TOKEN,
        HOME: dir,
        XDG_CONFIG_HOME: dir,
        ...more,
      }),
      stdout: "pipe",
      stderr: "pipe",
    }),
  );

describe("the scopes of a new token", () => {
  test("are in its help, all but those that need no token", async () => {
    const { code, out } = await pad(["token", "create", "--help"]);
    expect(code).toBe(0);
    for (const scope of SCOPES)
      expect([scope, out.includes(scope)]).toEqual([scope, !scope.endsWith(":public")]);
    // The list of commands above it stays a line for each.
    expect((await pad(["token", "--help"])).out).not.toContain("notes:read:self");
  });

  test("name the wrong one, and the nearest that is right", async () => {
    const create = (...scopes: string[]) =>
      pad(["token", "create", "--name", "x", ...scopes.flatMap((s) => ["--scope", s])]);
    const [near, far] = await Promise.all([
      create("files:read:self", "notes:read"),
      create("everything"),
    ]);
    expect(near).toMatchObject({ code: 1, raw: "" });
    expect(near.err).toContain('"notes:read" isn\'t');
    expect(near.err).toContain('Did you mean "notes:read:self"?');
    expect(far.err).toContain('"everything" isn\'t');
    expect(far.err).toContain("trash:purge:self");
    expect(far.err).not.toContain(":public");
  });
});

describe("a list that was cut", () => {
  test("says how many there are and how to see them, on stderr alone", async () => {
    const [usual, asked, ids] = await Promise.all([
      pad(["ls"]),
      pad(["ls", "--limit", "1", "#few"]),
      pad(["ls", "--ids", "-n", "2"]),
    ]);
    expect(usual.out.split("\n")).toHaveLength(LIST_LIMIT);
    expect(usual.err).toBe(`${LIST_LIMIT} of ${NOTES} notes: --limit ${NOTES} shows them all.`);
    expect(asked.err).toBe("1 of 2 notes: --limit 2 shows them all.");
    expect(ids.out.split("\n")).toHaveLength(2);
    expect(ids.err).toContain(`2 of ${NOTES} notes`);
  });

  test("is not one that ends where the limit does, nor JSON", async () => {
    const [exact, json] = await Promise.all([
      pad(["ls", "#few", "--limit", "2"]),
      pad(["ls", "--limit", "1", "--json"]),
    ]);
    expect(exact).toMatchObject({ code: 0, err: "" });
    expect(json).toMatchObject({ code: 0, err: "" });
  });

  test("reaches past what one answer has, so its advice works", async () => {
    const many = LIST_MOST + 2;
    const large = await testServer();
    await apiOn(large.url, "human")(
      "POST",
      "/api/import",
      Array.from({ length: many }, (_, i) => ({
        id: `imported-${i}`,
        title: `Imported ${i}`,
        body: "",
      })),
    );
    const at = { PAD_URL: large.url.origin, PAD_TOKEN: "" };
    const [all, cut, zero] = await Promise.all([
      pad(["ls", "--ids", "--limit", `${many}`], at),
      pad(["ls", "--ids", "--limit", `${many - 1}`], at),
      pad(["ls", "--limit", "0"], at),
    ]);
    expect(new Set(all.out.split("\n")).size).toBe(many);
    expect(all).toMatchObject({ code: 0, err: "" });
    expect(cut.err).toBe(`${many - 1} of ${many} notes: --limit ${many} shows them all.`);
    expect(zero.code).toBe(1);
    await large.stop();
  });

  test("is told as cut when a note moves from one answer to the next meanwhile", async () => {
    const note = (i: number) => ({ id: `moving-${i}`, title: `${i}`, tags: [], progress: {} });
    using moving = Bun.serve({
      port: 0,
      fetch: ({ url }) => {
        const { pathname, searchParams } = new URL(url);
        if (pathname.endsWith("/count")) return Response.json({ count: 3 * LIST_MOST });
        const offset = Number(searchParams.get("offset") ?? 0);
        // The last note of the first answer is pushed into the second.
        const from = offset ? offset - 1 : 0;
        return Response.json(Array.from({ length: LIST_MOST }, (_, i) => note(from + i)));
      },
    });
    const { out, err } = await pad(["ls", "--ids", "--limit", `${2 * LIST_MOST}`], {
      PAD_URL: moving.url.origin,
    });
    expect(out.split("\n")).toHaveLength(2 * LIST_MOST - 1);
    expect(err).toContain(`${2 * LIST_MOST - 1} of ${3 * LIST_MOST} notes`);
  });

  test("still says so when the server can't count", async () => {
    using older = Bun.serve({
      port: 0,
      fetch: ({ url }) =>
        new URL(url).pathname === "/api/notes"
          ? fetch(new URL(`/api/notes${new URL(url).search}`, server.url), {
              headers: { authorization: `Bearer ${TOKEN}` },
            })
          : Response.json({ error: "notFound", message: "No such endpoint" }, { status: 404 }),
    });
    const { code, err } = await pad(["ls"], { PAD_URL: older.url.origin });
    expect([code, err]).toEqual([
      0,
      `${LIST_LIMIT} notes, and there may be more: --limit <number> shows more.`,
    ]);
  });
});

describe("a command refused for lack of a sign-in", () => {
  test("names the command that signs in, and the server", async () => {
    const [{ code, raw, err }, json] = await Promise.all([
      pad(["ls"], { PAD_TOKEN: "" }),
      pad(["ls", "--json"], { PAD_TOKEN: "" }),
    ]);
    expect([code, raw]).toEqual([1, ""]);
    expect(err).toContain(`pad login ${server.url.origin}`);
    expect(JSON.parse(json.err)).toMatchObject({
      code: "unauthorized",
      error: expect.stringContaining("pad login"),
    });
  });

  test("blames PAD_TOKEN when that is what was refused: a new sign-in wouldn't be used", async () => {
    const { code, err } = await pad(["ls"], { PAD_TOKEN: "padpat_wrong" });
    expect(code).toBe(1);
    expect(err).toContain("PAD_TOKEN");
    expect(err).not.toContain("padpat_wrong");
  });

  test("names the file of a sign-in that was chosen by file, which pad login alone doesn't write", async () => {
    const file = join(dir, "bot.json");
    writeFileSync(file, JSON.stringify({ url: server.url.origin, token: "padpat_revoked" }));
    const config = ClientConfig.layerAt({ file });
    const refused = await Effect.runPromise(
      Effect.flatMap(Client, (client) => Effect.flip(client.tags())).pipe(
        Effect.provide(Client.layer("mcp", { author: "bot" }, config)),
      ),
    );
    const command = /`(.+?)`/.exec(refused.message)![1]!;
    expect(command).toBe(`PAD_TOKEN_FILE="${file}" pad login ${server.url.origin}`);
  });

  test("names pad agent add under an agent", async () => {
    mkdirSync(join(dir, "scratchpad", "agents"), { recursive: true });
    writeFileSync(
      join(dir, "scratchpad", "agents", "codex.json"),
      JSON.stringify({ url: server.url.origin, token: "padpat_revoked" }),
    );
    const names = ["codex", "never-added"];
    const answers = await Promise.all(
      names.map(async (name) => ({
        name,
        ...(await pad(["ls", "--agent", name], { PAD_URL: "", PAD_TOKEN: "" })),
      })),
    );
    for (const { name, code, err } of answers) {
      expect(code).toBe(1);
      expect(err).toContain(`pad agent add ${name}`);
      expect(err).not.toContain("pad login");
    }
  });
});

describe("pad status", () => {
  test("exits 1 when nothing is there, and still says where it looked", async () => {
    const gone = { PAD_URL: "http://127.0.0.1:9" };
    const [words, json] = await Promise.all([
      pad(["status"], gone),
      pad(["status", "--json"], gone),
    ]);
    expect(words).toMatchObject({ code: 1, err: "" });
    expect(words.out).toContain("http://127.0.0.1:9  UNREACHABLE");
    expect(json.code).toBe(1);
    expect(JSON.parse(json.out)).toMatchObject({ reachable: false });
    expect((await pad(["status"])).code).toBe(0);
    // Some systems drop what is sent to a closed port, and it waits to the end.
  }, 30_000);

  test("gives up on a server that is silent, or stops half way, in a few seconds", async () => {
    using mute = Bun.serve({ port: 0, idleTimeout: 60, fetch: () => new Promise(() => {}) });
    using half = Bun.serve({
      port: 0,
      idleTimeout: 60,
      fetch: () =>
        new Response(
          new ReadableStream({ start: (body) => body.enqueue(new TextEncoder().encode("{")) }),
        ),
    });
    const began = performance.now();
    const answers = await Promise.all(
      [mute, half].map(({ url }) => pad(["status"], { PAD_URL: url.origin })),
    );
    for (const { code, out } of answers)
      expect([code, out]).toEqual([1, expect.stringContaining("UNREACHABLE")]);
    expect(performance.now() - began).toBeLessThan(15_000);
  }, 30_000);

  test("doesn't call a server unreachable that it never asked", async () => {
    const { code, out } = await pad(["status", "--agent", "nobody"], {
      PAD_URL: "",
      PAD_TOKEN: "",
    });
    expect(code).toBe(1);
    expect(out).toContain("not asked");
    expect(out).toContain("not signed in");
  });
});
