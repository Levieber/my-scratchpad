import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";

import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { type Client, type Mistake, MISTAKES, type Shown } from "@test/mistakes";
import { ROOT, spawnEnv, type TestServer, testServer } from "@test/support";

import type { AnsweredNote, RecurringRule } from "@/shared/domain";
import type { PlaygroundResult } from "@/shared/playground";

let server: TestServer;
let mcp: McpClient;
let env: Record<string, string>;
/** What the app shows of each mistake, by language. */
let shown: Record<string, Map<Mistake, string>>;

const post = async <T,>(path: string, data: unknown) =>
  (await (
    await fetch(new URL(path, server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    })
  ).json()) as T;

const inApp = async (given: Shown, lang: string) => {
  const run = Bun.spawn(["bun", join(ROOT, "test", "mistakes-app.tsx"), lang], {
    stdin: new Blob([JSON.stringify(given)]),
    stdout: "pipe",
    stderr: "inherit",
  });
  const drawn = JSON.parse(await new Response(run.stdout).text()) as string[];
  return new Map(MISTAKES.map((mistake, i) => [mistake, drawn[i]!]));
};

beforeAll(async () => {
  server = await testServer();
  env = spawnEnv({ PAD_URL: server.url.origin, PAD_TOKEN: "", XDG_CONFIG_HOME: "/nonexistent" });
  mcp = new McpClient({ name: "mistakes", version: "0" });
  await mcp.connect(
    new StdioClientTransport({ command: "bun", args: [join(ROOT, "src", "mcp.ts")], env }),
  );
  const notes = await Promise.all(
    MISTAKES.map(({ body, tags }) =>
      post<AnsweredNote>("/api/notes", { body: body || "A note", tags }),
    ),
  );
  const rules = (await (
    await fetch(new URL("/api/recurring", server.url))
  ).json()) as RecurringRule[];
  const queries = MISTAKES.map(({ query = "" }) => query);
  const [en, pt] = await Promise.all(
    ["en", "pt-BR"].map((lang) => inApp({ notes, rules, queries }, lang)),
  );
  shown = { en: en!, "pt-BR": pt! };
}, 20_000);

afterAll(async () => {
  await mcp.close();
  await server.stop();
});

const pad = async (...args: string[]) => {
  const run = Bun.spawn(["bun", join(ROOT, "src", "cli.ts"), ...args], {
    env,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
    run.exited,
  ]);
  return { out, err, code };
};

let views = 0;
/** A name no view has yet. */
const viewName = () => `Mistaken ${(views += 1)}`;

const inTool = async (name: string, args: Record<string, unknown>) =>
  (await mcp.callTool({ name, arguments: args })).structuredContent;

/** The problems a client answers, holding what the mistake says. */
const holds = (answer: unknown, { says }: Mistake) =>
  expect((answer as Pick<AnsweredNote, "problems">).problems).toContainEqual(
    expect.objectContaining(says),
  );

/** What is written by hand is told in English in every language of the app, and said to be English. */
const inBoth = (mistake: Mistake) => {
  const told = Bun.escapeHTML(mistake.says.message).replaceAll("&#39;", "&#x27;");
  for (const drawn of Object.values(shown))
    expect(drawn.get(mistake)).toMatch(
      new RegExp(`<(p|span)[^>]* lang="en"[^>]*>(?:(?!</\\1>).)*?${RegExp.escape(told)}<`),
    );
};

/** How each client tells a mistake, when it is tried on sample notes and when it is saved. */
const ask: Record<Client, Record<Mistake["told"][number], (m: Mistake) => Promise<void> | void>> = {
  api: {
    tried: async (m) => holds(await post<PlaygroundResult>("/api/playground", { body: m.body }), m),
    saved: async (m) => {
      const made = await post<AnsweredNote>("/api/notes", { body: m.body, tags: m.tags });
      holds(made, m);
      holds(await (await fetch(new URL(`/api/notes/${made.id}`, server.url))).json(), m);
    },
    // A list has no place for them.
    searched: async (m) => {
      for (const path of ["/api/notes", "/api/notes/count", "/api/totals"]) {
        const url = new URL(path, server.url);
        url.searchParams.set("q", m.query!);
        const res = await fetch(url);
        expect(res.status).toBe(200);
        holds({ problems: JSON.parse(res.headers.get("x-pad-problems")!) }, m);
      }
    },
    viewed: async (m) => {
      const { position: _place, ...says } = m.says;
      const made = await post("/api/views", { name: viewName(), query: m.query });
      holds(made, { ...m, says: { ...says, field: "query" } });
    },
  },
  mcp: {
    tried: async (m) => {
      holds(await inTool("scratchpad_try", { body: m.body }), m);
    },
    saved: async (m) => {
      holds(await inTool("scratchpad_create", { body: m.body, tags: m.tags }), m);
    },
    searched: async (m) => {
      holds(await inTool("scratchpad_search", { query: m.query }), m);
      holds(await inTool("scratchpad_count", { query: m.query }), m);
    },
    viewed: async (m) =>
      holds(await inTool("scratchpad_save_view", { name: viewName(), query: m.query }), m),
  },
  pad: {
    tried: async ({ body, says }) => {
      const { out, code } = await pad("try", body);
      expect(out).toContain(`line ${says.line}, `);
      expect(out).toContain(says.message);
      expect(code).toBe(1);
    },
    // Saved all the same: the id alone on stdout, for a script, and what is wrong on stderr.
    saved: async ({ body, tags = [], says }) => {
      const { out, err, code } = await pad("add", body, ...tags.flatMap((tag) => ["--tag", tag]));
      expect(out).toMatch(/^\w+\n$/);
      expect(err).toContain(says.message);
      expect(code).toBe(0);
    },
    searched: async ({ query, says }) => {
      const { out, err, code } = await pad("ls", "--json", "--", query!);
      expect(JSON.parse(out)).toBeArray();
      expect(err).toContain(says.message);
      expect(code).toBe(0);
    },
    viewed: async ({ query, says }) => {
      const { err, code } = await pad("views", "add", viewName(), "--", query!);
      expect(err).toContain(says.message);
      expect(code).toBe(0);
    },
  },
  app: {
    // The note's own Write view and schedule line are where the playground's text shows as well.
    tried: () => {},
    saved: (mistake) => {
      inBoth(mistake);
      // The rest of the line is in the app's own.
      if (mistake.tags) {
        expect(shown["en"]!.get(mistake)).toContain('aria-label="Recurring schedule"');
        expect(shown["pt-BR"]!.get(mistake)).not.toContain("Recurring schedule");
      }
    },
    // One component, in the notes' toolbar and in the dialogs that save a search.
    searched: (mistake) => inBoth(mistake),
    viewed: (mistake) => inBoth(mistake),
  },
  raycast: {
    tried: () => Promise.reject(new Error("no row says Raycast tells anything yet")),
    saved: () => Promise.reject(new Error("no row says Raycast tells anything yet")),
    searched: () => Promise.reject(new Error("no row says Raycast tells anything yet")),
    viewed: () => Promise.reject(new Error("no row says Raycast tells anything yet")),
  },
};

describe.each(MISTAKES.map((mistake) => [mistake.what, mistake] as const))("%s", (_, mistake) => {
  for (const [client, answer] of Object.entries(mistake.clients) as [
    Client,
    Mistake["clients"][Client],
  ][])
    if (answer === "told")
      for (const when of mistake.told)
        test(`${client} tells it when it is ${when}`, async () => {
          await ask[client][when](mistake);
        });
});
