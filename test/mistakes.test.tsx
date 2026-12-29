import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  type Api,
  connect,
  createApi,
  describeError,
  describeSaved,
  describeSearch,
} from "@integrations/apps/raycast/src/helpers/client";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  type Client,
  ELSEWHERE,
  type Mistake,
  MISTAKES,
  type Refusal,
  REFUSALS,
  type Shown,
} from "@test/mistakes";
import { ROOT, spawnEnv, type TestServer, testServer } from "@test/support";

import type { CreatedToken } from "@/modules/access/domain/schemas";
import type { PlaygroundResult } from "@/modules/docs/domain/playground";
import type { AnsweredNote, RecurringRule } from "@/shared/domain/domain";
import type { ErrorBody, ErrorDetails } from "@/shared/domain/errors";
import { PROBLEMS } from "@/shared/domain/problems";

let server: TestServer;
let mcp: McpClient;
let env: Record<string, string>;
/** What the app shows of each mistake, by language. */
let shown: Record<string, Map<Mistake, string>>;
/** What it says of each refusal, by language. */
let worded: Record<string, Map<Refusal, string>>;
let raycast: Api;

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
  const { drawn, worded: words } = JSON.parse(await new Response(run.stdout).text()) as {
    drawn: string[];
    worded: string[];
  };
  return {
    shown: new Map(MISTAKES.map((mistake, i) => [mistake, drawn[i]!])),
    worded: new Map(REFUSALS.map((refusal, i) => [refusal, words[i]!])),
  };
};

const askApi = ({ clients: { api } }: Refusal) =>
  fetch(new URL(api.path, server.url), {
    method: api.method,
    ...(api.body !== undefined && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(api.body),
    }),
  });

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
  const refusals = await Promise.all(
    REFUSALS.map(async (refusal) => {
      const res = await askApi(refusal);
      return { status: res.status, body: await res.json() };
    }),
  );
  const [en, pt] = await Promise.all(
    ["en", "pt-BR"].map((lang) => inApp({ notes, rules, queries, refusals }, lang)),
  );
  shown = { en: en!.shown, "pt-BR": pt!.shown };
  worded = { en: en!.worded, "pt-BR": pt!.worded };
  const { token } = await post<CreatedToken>("/api/tokens", {
    name: "Raycast",
    scopes: ["notes:read:self", "notes:write:self"],
  });
  const held = { client_id: "x", access_token: token, refresh_token: "x", expires_at: Infinity };
  const never = () => Promise.reject(new Error("it is signed in already"));
  raycast = createApi(
    connect(server.url.origin, {
      read: () => Promise.resolve(held),
      withLock: never,
      write: never,
      clear: never,
      signIn: never,
    }),
  );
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
      new RegExp(`<(p|span|div)[^>]* lang="en"[^>]*>(?:(?!</\\1>).)*?${RegExp.escape(told)}<`),
    );
};

/** How each client tells a mistake, when it is tried on sample notes and when it is saved. */
const ask: Record<
  Client,
  Record<Mistake["told"][number], ((m: Mistake) => Promise<void> | void) | { never: string }>
> = {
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
      expect(out).toMatch(/^[\w-]+\n$/);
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
    tried: { never: "the note's own Write view is where the playground's text shows as well" },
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
    tried: { never: "it has no playground" },
    saved: async ({ body, tags = [], says }) => {
      const made = await raycast.createNote({ body, tags: [...tags] });
      expect(describeSaved("Note created", made).message).toContain(says.message);
      const edited = await raycast.updateNote(made, { title: "Edited" });
      expect(describeSaved("Note saved", edited).message).toContain(says.message);
    },
    searched: ({ query, says }) => expect(describeSearch(query!)).toContain(says.message),
    viewed: { never: "it saves no view, and runs a saved one as a search" },
  },
};

/** Every detail an error can carry, by type: a new one doesn't compile until it is listed here. */
const DETAILS: Record<keyof ErrorDetails, true> = {
  rule: true,
  params: true,
  within: true,
  position: true,
  formula: true,
  problems: true,
};

describe("the lists hold every kind of mistake, so a new one is told by every client", () => {
  test("each problem code", () => {
    const listed = new Set<string>([
      ...MISTAKES.map(({ says }) => says.code),
      ...REFUSALS.flatMap(({ says }) => says.problems?.map(({ code }) => code!) ?? []),
      ...Object.keys(ELSEWHERE),
    ]);
    expect(Object.keys(PROBLEMS).filter((code) => !listed.has(code))).toEqual([]);
  });

  test("a code held by another test is in that test", () => {
    for (const [code, file] of Object.entries(ELSEWHERE))
      expect(readFileSync(join(ROOT, file), "utf8")).toContain(`"${code}"`);
  });

  test("each detail of an error", () => {
    const listed = new Set(REFUSALS.flatMap(({ says }) => Object.keys(says)));
    expect(Object.keys(DETAILS).filter((detail) => !listed.has(detail))).toEqual([]);
  });
});

describe.each(MISTAKES.map((mistake) => [mistake.what, mistake] as const))("%s", (_, mistake) => {
  for (const [client, answer] of Object.entries(mistake.clients) as [
    Client,
    Mistake["clients"][Client],
  ][])
    if (answer === "told")
      for (const when of mistake.told) {
        const tell = ask[client][when];
        if (typeof tell !== "function") continue;
        test(`${client} tells it when it is ${when}`, async () => {
          await tell(mistake);
        });
      }
});

describe.each(REFUSALS.map((refusal) => [refusal.what, refusal] as const))(
  "refused: %s",
  (_, refusal) => {
    const { says, portuguese, clients } = refusal;
    const { error, ...details } = says;
    const whole = {
      ...details,
      ...(says.problems && { problems: says.problems.map((p) => expect.objectContaining(p)) }),
    };

    test("api", async () => {
      expect(await (await askApi(refusal)).json()).toEqual({ error, ...whole });
    });

    if (!("never" in clients.pad))
      test("pad, in words and as JSON", async () => {
        const args = clients.pad as readonly string[];
        const [words, json] = await Promise.all([pad(...args), pad(...args, "--json")]);
        expect([words.code, json.code]).toEqual([1, 1]);
        expect(words.err).toContain(`pad: ${says.message}`);
        if (says.formula)
          expect(words.err).toContain(`\n  ${says.formula}\n  ${" ".repeat(says.position!)}^`);
        expect(JSON.parse(json.err)).toEqual({
          ...whole,
          message: undefined,
          error: says.message,
          code: error,
          request_id: expect.any(String),
        });
      });

    if (!("never" in clients.mcp))
      test("mcp, in words and as JSON", async () => {
        const [name, args, message = says.message] = clients.mcp as [
          string,
          Record<string, unknown>,
          string?,
        ];
        const { isError, content } = (await mcp.callTool({ name, arguments: args })) as {
          isError: boolean;
          content: { text: string }[];
        };
        expect(isError).toBe(true);
        expect(content[0]!.text).toStartWith(message);
        expect(JSON.parse(content[1]!.text)).toEqual({
          error,
          ...whole,
          message,
          request_id: expect.any(String),
        });
      });

    test("the app, in each language", () => {
      expect(worded["en"]!.get(refusal)).toBe(says.message);
      expect(worded["pt-BR"]!.get(refusal)).toBe(portuguese);
    });

    const { raycast: call } = clients;
    if (typeof call === "function")
      test("raycast, each field that is wrong", async () => {
        const failure = await call(raycast).catch((e: unknown) => e);
        const { title, message = "" } = describeError(failure);
        expect(title).toBe(says.message);
        const { problems = [] } = (await (await askApi(refusal)).json()) as ErrorBody;
        for (const problem of problems.slice(1)) expect(message).toContain(problem.message);
      });
  },
);
