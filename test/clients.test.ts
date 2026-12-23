// docs/clients.md is the contract that every client can do the same across the API: each endpoint
// in openapi.json reaches the PWA, `pad`, MCP and Raycast, and each view option a `pad-view` block,
// or the doc says why not. This test keeps the doc and the code from drifting apart.
import { afterAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  type Auth,
  connect,
  createApi,
  describeError,
} from "@integrations/apps/raycast/src/client";
import { ROOT } from "@test/support";
import { Glob } from "bun";
import type * as Command from "effect/cli/Command";
import type * as HelpDoc from "effect/cli/HelpDoc";
import * as Effect from "effect/Effect";

import { commands } from "@/cli/commands/all";
import { Client } from "@/client/client";
import { reporting } from "@/mcp/calls";
import { Notes } from "@/mcp/tools";
import { openapi } from "@/server/docs/openapi";
import { parseComponentBlock } from "@/shared/components";
import {
  GROUP_BY_SHAPES,
  GroupRulesOption,
  KnownViewOptions,
  type Note,
  SortOption,
} from "@/shared/domain";
import { embedOptions, readEmbed } from "@/shared/embeds";
import { CLIENTS, MCP_OPERATIONS, PAD_OPERATIONS, REQUEST_ID_HEADER } from "@/shared/operations";
import { isAppAddress } from "@/shared/pages";
import { answerOf, explain } from "@/web/lib/api-error";

const doc = readFileSync(join(ROOT, "docs/clients.md"), "utf8");
const raycastApiSource = readFileSync(join(ROOT, "integrations/apps/raycast/src/api.ts"), "utf8");
const raycastClientSource = readFileSync(
  join(ROOT, "integrations/apps/raycast/src/client.ts"),
  "utf8",
);

/** Reads every `METHOD /api/...` the PWA actually calls (routes + helpers + download link). */
function pwaEndpoints(): Set<string> {
  const found = new Set<string>();
  const normalize = (pathAndQuery: string) =>
    pathAndQuery
      .replace(/\$\{purge[^}]*\}/g, "")
      .replace(/\$\{query\}/g, "")
      .replace(/\$\{search\}/g, "")
      .split("?")[0]!
      .replace(
        /^\/api\/notes\/\$\{[^}]+\}\/properties\/\$\{[^}]+\}\/history$/,
        "/api/notes/{id}/properties/{name}/history",
      )
      .replace(
        /^\/api\/notes\/\$\{[^}]+\}\/revisions\/\$\{[^}]+\}$/,
        "/api/notes/{id}/revisions/{rev}",
      )
      .replace(/^\/api\/backups\/\$\{[^}]+\}$/, "/api/backups/{name}")
      .replace(/^\/api\/shared\/\$\{[^}]+\}$/, "/api/shared/{token}")
      .replace(/^\/api\/invites\/preview\/\$\{[^}]+\}$/, "/api/invites/preview/{token}")
      .replace(/^\/api\/invites\/\$\{[^}]+\}\/accept$/, "/api/invites/{token}/accept")
      .replace(/\/\$\{[^}]+\}/g, "/{id}");

  for (const rel of ["src/web/lib/api.ts", "src/web/lib/api-access.ts"]) {
    const src = readFileSync(join(ROOT, rel), "utf8");
    for (const m of src.matchAll(
      /req<[^>]*>\(\s*"([A-Z]+)"\s*,\s*(?:[^,\n]*?`(\/api\/[^`]+)`|"(\/api\/[^"]+)")/g,
    )) {
      found.add(`${m[1]!} ${normalize(m[2] ?? m[3]!)}`);
    }
    for (const [helper, endpoint] of [
      ["listPath(", "GET /api/notes"],
      ["totalsPath(", "GET /api/totals"],
      ["historyPath(", "GET /api/notes/{id}/properties/{name}/history"],
      ["exportPath(", "GET /api/export"],
    ] as const) {
      if (src.includes(helper)) found.add(endpoint);
    }
  }
  const sharedSrc = readFileSync(join(ROOT, "src/web/lib/shared-note.ts"), "utf8");
  for (const m of sharedSrc.matchAll(/fetch\(\s*`(\/api\/[^`]+)`/g))
    found.add(`GET ${normalize(m[1]!)}`);
  const backupsSrc = readFileSync(
    join(ROOT, "src/web/components/settings/backups-section.tsx"),
    "utf8",
  );
  for (const m of backupsSrc.matchAll(/href=\{`(\/api\/[^`]+)`\}/g))
    found.add(`GET ${normalize(m[1]!)}`);
  return found;
}

const isRouteToken = (token: string) =>
  token === "/" || /^\/(?:[a-z]+(?:\/[a-z]+)*|s#<token>|invite#<token>)$/.test(token);

/** Checks `pad-view` block keys mentioned in `## Views` parse cleanly in v1 and TOML blocks. */
const VIEW_BLOCK_SAMPLES: Record<string, { v1: string; toml: string }> = {
  "view:": { v1: "view: Inbox", toml: 'view = "Inbox"' },
  "query:": { v1: "query: x", toml: 'query = "x"' },
  "layout:": { v1: "query: x\nlayout: board", toml: 'query = "x"\nlayout = "board"' },
};

/** Raycast OAuth helpers verified directly against the imports/calls in Raycast's source. */
const RAYCAST_OAUTH_HELPERS = new Set(["discover", "register", "exchangeCode", "revoke"]);
const raycastUsesOAuthHelper = (name: string) =>
  RAYCAST_OAUTH_HELPERS.has(name) &&
  new RegExp(`\\b${name}\\s*\\(`).test(name === "revoke" ? raycastClientSource : raycastApiSource);

/** Normalizes a concrete request URL/path into an OpenAPI template endpoint key. */
function normalizeEndpoint(method: string, pathAndQuery: string): string {
  const path = pathAndQuery
    .split("?")[0]!
    .replace(/^\/api\/notes\/[^/]+/, "/api/notes/{id}")
    .replace(/^\/api\/pins\/[^/]+/, "/api/pins/{id}");
  return `${method.toUpperCase()} ${path}`;
}

/** Invokes each Raycast `createApi` method against a spy to capture the real endpoint it calls. */
async function raycastEndpoints(): Promise<Map<string, string>> {
  const calls: string[] = [];
  const api = createApi({
    url: "http://127.0.0.1:7777",
    request: async <T>(path: string, init?: RequestInit): Promise<T> => {
      calls.push(normalizeEndpoint(init?.method ?? "GET", path));
      return (path.includes("/share") ? { share: {} } : undefined) as T;
    },
  });
  const note = { id: "n1", updated_at: "2026-01-01T00:00:00.000Z" } as Note;
  const invocations: Record<string, () => unknown> = {
    listNotes: () => api.listNotes("q"),
    getNote: () => api.getNote("n1"),
    createNote: () => api.createNote({ body: "x" }),
    updateNote: () => api.updateNote(note, { body: "y" }),
    deleteNote: () => api.deleteNote(note),
    restoreNote: () => api.restoreNote("n1"),
    previewLinkRename: () => api.previewLinkRename("n1", "Old"),
    renameLinks: () => api.renameLinks(note, "Old"),
    listPins: () => api.listPins(),
    pinNote: () => api.pinNote("n1"),
    unpinNote: () => api.unpinNote("n1"),
    listTags: () => api.listTags(),
    listViews: () => api.listViews(),
    shareNote: () => api.shareNote("n1"),
    unshareNote: () => api.unshareNote("n1"),
  };
  // Fail immediately if a new non-URL method is added to `createApi` without updating this map.
  const apiMethods = Object.keys(api).filter((k) => !k.endsWith("Url"));
  expect(Object.keys(invocations).toSorted()).toEqual(apiMethods.toSorted());

  const endpoints = new Map<string, string>();
  for (const [name, invoke] of Object.entries(invocations)) {
    calls.length = 0;
    await invoke();
    expect([name, calls.length]).toEqual([name, 1]);
    endpoints.set(name, calls[0]!);
  }
  return endpoints;
}

/** The rows of the table under `## heading`, each cell trimmed. */
function table(heading: string): string[][] {
  const section = doc.split(/^## /m).find((s) => s.startsWith(`${heading}\n`));
  if (!section) throw new Error(`docs/clients.md has no "## ${heading}"`);
  return section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) =>
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    );
}

const quoted = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);

/** A cell names what does it, or says why the client can't: "**No**: <reason>". */
const refusal = (cell: string) => /^\*\*No\*\*: \S/.test(cell);

const subcommands = (command: Command.Command.Any) =>
  command.subcommands.flatMap((group) => group.commands);

const hasHelpDoc = (
  command: Command.Command.Any,
): command is Command.Command.Any & {
  readonly buildHelpDoc: (path: readonly string[]) => HelpDoc.HelpDoc;
} => "buildHelpDoc" in command && typeof command.buildHelpDoc === "function";

/**
 * Whether `pad <words> [--flag ...]` is a real command: each word before flags is a name or alias
 * under the one before, and every `--flag` exists on that command.
 */
function isPadCommand(line: string) {
  const [first, ...rest] = line.split(" ");
  if (first !== "pad") return false;
  const firstFlag = rest.findIndex((token) => token.startsWith("--"));
  const words = firstFlag === -1 ? rest : rest.slice(0, firstFlag);
  const flagTokens = firstFlag === -1 ? [] : rest.slice(firstFlag);
  if (words.length === 0 || flagTokens.some((t) => !t.startsWith("--"))) return false;
  const flags = flagTokens.map((f) => f.slice(2));
  let level: readonly Command.Command.Any[] = commands;
  let current: Command.Command.Any | undefined;
  for (const word of words) {
    current = level.find((c) => c.name === word || c.alias === word);
    if (!current) return false;
    level = subcommands(current);
  }
  if (!current) return false;
  if (flags.length === 0) return true;
  if (!hasHelpDoc(current)) return false;
  const knownFlags = new Set(current.buildHelpDoc([]).flags.map((f) => f.name));
  return flags.every((flag) => knownFlags.has(flag));
}

const ENDPOINT_TABLES = [
  "Notes",
  "History",
  "Signing in",
  "Recently deleted",
  "Shares",
  "Views",
  "Data and the server",
] as const;

const allOpenApiEndpoints = () =>
  Object.entries(openapi.paths)
    .flatMap(([path, ops]) =>
      Object.keys(ops)
        .filter((method) => method !== "parameters")
        .map((method) => `${method.toUpperCase()} ${path}`),
    )
    .toSorted((a, b) => a.localeCompare(b));

describe("docs/clients.md: API parity", () => {
  const rows = ENDPOINT_TABLES.flatMap((heading) =>
    table(heading).map((row) => ({ heading, row })),
  );

  test("every endpoint in openapi.json has a row, and every row names real endpoints", () => {
    const documented = new Set<string>();
    const singleEndpointRows: string[] = [];
    for (const { heading, row } of rows) {
      const [feature, api] = row;
      const named = quoted(api!);
      expect([heading, feature, named.length > 0]).toEqual([heading, feature, true]);
      for (const endpoint of named) documented.add(endpoint);
      if (named.length === 1) singleEndpointRows.push(named[0]!);
    }
    expect([...documented].toSorted((a, b) => a.localeCompare(b))).toEqual(allOpenApiEndpoints());
    expect(singleEndpointRows.length).toBe(new Set(singleEndpointRows).size);
  });

  test("each row names a PWA place, a pad command, an MCP tool and a Raycast method that exist, or says why not", async () => {
    const tools = new Set(Object.keys(Notes.tools));
    const raycast = await raycastEndpoints();
    for (const { heading, row } of rows) {
      const [feature, api, pwa, pad, mcp, raycastCell] = row;
      const rowEndpoints = new Set(quoted(api!));
      expect([heading, feature, pwa]).toEqual([heading, feature, expect.stringMatching(/\S/)]);
      if (pwa!.startsWith("**No**"))
        expect([heading, feature, "PWA", refusal(pwa!)]).toEqual([heading, feature, "PWA", true]);
      for (const [client, cell, exists] of [
        ["pad", pad!, isPadCommand],
        ["MCP", mcp!, (name: string) => tools.has(name)],
        [
          "Raycast",
          raycastCell!,
          (name: string) => raycast.has(name) || raycastUsesOAuthHelper(name),
        ],
      ] as const) {
        const named = quoted(cell);
        expect([heading, feature, client, named.length > 0 || refusal(cell)]).toEqual([
          heading,
          feature,
          client,
          true,
        ]);
        if (!refusal(cell))
          for (const name of named) {
            expect([heading, feature, name, exists(name)]).toEqual([heading, feature, name, true]);
            if (client === "Raycast" && raycast.has(name))
              expect([heading, feature, name, rowEndpoints.has(raycast.get(name)!)]).toEqual([
                heading,
                feature,
                name,
                true,
              ]);
          }
      }
    }
  });

  test("every Raycast API method is documented in the tables", async () => {
    const raycast = await raycastEndpoints();
    const documented = new Set(
      rows
        .filter(({ row }) => !refusal(row[5]!))
        .flatMap(({ row }) => quoted(row[5]!))
        .filter((name) => !RAYCAST_OAUTH_HELPERS.has(name)),
    );
    expect([...documented].toSorted()).toEqual([...raycast.keys()].toSorted());
  });

  test("PWA cells match real app routes and API calls in src/web/", () => {
    const live = pwaEndpoints();
    expect(live.size).toBeGreaterThan(0);
    for (const { heading, row } of rows) {
      const [feature, api, pwa] = row;
      const endpoints = quoted(api!);
      if (refusal(pwa!)) {
        for (const ep of endpoints)
          expect([heading, feature, "PWA marked No but called", ep, live.has(ep)]).toEqual([
            heading,
            feature,
            "PWA marked No but called",
            ep,
            false,
          ]);
        continue;
      }
      for (const ep of endpoints)
        expect([heading, feature, "PWA missing call", ep, live.has(ep)]).toEqual([
          heading,
          feature,
          "PWA missing call",
          ep,
          true,
        ]);
      for (const token of quoted(pwa!)) {
        if (!isRouteToken(token)) continue;
        const [sample] = token.replace("<token>", "tok").split("#");
        expect([heading, feature, token, isAppAddress(sample!)]).toEqual([
          heading,
          feature,
          token,
          true,
        ]);
      }
    }
  });

  test("every PWA api/accessApi method is referenced outside api.ts and api-access.ts", () => {
    const apiFiles = ["src/web/lib/api.ts", "src/web/lib/api-access.ts"];
    const methods = apiFiles.flatMap((rel) =>
      [
        ...readFileSync(join(ROOT, rel), "utf8").matchAll(/^  ([a-zA-Z]\w*):\s*(?:async\s*)?\(/gm),
      ].map((m) => m[1]!),
    );
    expect(methods.length).toBeGreaterThan(0);
    const corpus = [...new Glob("src/web/**/*.{ts,tsx}").scanSync({ cwd: ROOT })]
      .filter((rel) => !apiFiles.includes(rel))
      .map((rel) => readFileSync(join(ROOT, rel), "utf8"))
      .join("\n");
    const unused = methods.filter((name) => !new RegExp(`\\.${name}\\b`).test(corpus));
    expect(unused).toEqual([]);
  });

  test("Views pad-view block column is documented and every named key parses", () => {
    const views = table("Views");
    expect(views.length).toBeGreaterThan(0);
    for (const [feature, , , , , , block] of views) {
      expect([feature, block]).toEqual([feature, expect.stringMatching(/^n\/a\b/)]);
      for (const key of quoted(block!)) {
        const sample = VIEW_BLOCK_SAMPLES[key];
        expect([feature, key, Boolean(sample)]).toEqual([feature, key, true]);
        if (!sample) continue;
        expect([feature, key, Boolean(readEmbed(sample.v1))]).toEqual([feature, key, true]);
        expect([
          feature,
          key,
          parseComponentBlock("pad-view", undefined, sample.toml).status,
        ]).toEqual([feature, key, "ok"]);
      }
    }
  });

  test("the program's own commands exist, and say why no other client has them", () => {
    const own = table("The program itself");
    expect(own.length).toBeGreaterThan(0);
    for (const [feature, pwa, pad, mcp, raycastCell] of own) {
      for (const cell of [pwa, mcp, raycastCell])
        expect([feature, refusal(cell!)]).toEqual([feature, true]);
      const named = quoted(pad!);
      expect([feature, named.length > 0]).toEqual([feature, true]);
      for (const name of named)
        expect([feature, name, isPadCommand(name)]).toEqual([feature, name, true]);
    }
  });

  test("every MCP tool is documented in the tables", () => {
    const documentedTools = new Set(
      rows.filter(({ row }) => !refusal(row[4]!)).flatMap(({ row }) => quoted(row[4]!)),
    );
    expect([...documentedTools].toSorted()).toEqual(Object.keys(Notes.tools).toSorted());
  });
});

/** Every field of every view option this version knows, as `option.field`. */
function optionFields() {
  const shapes: Record<string, readonly { fields: Record<string, unknown> }[]> = {
    sort: [SortOption],
    groupBy: GROUP_BY_SHAPES,
    // Keyed by group, each the same shape.
    groups: [GroupRulesOption],
  };
  return Object.keys(KnownViewOptions.fields).flatMap((option) => {
    const known = shapes[option];
    if (!known) return [option];
    return [...new Set(known.flatMap((shape) => Object.keys(shape.fields)))].map(
      (field) => `${option}.${field}`,
    );
  });
}

/** A block that sets each option field; its last line's key is the one the doc must name. */
const BLOCKS: Record<string, string> = {
  "sort.by": "sort: title",
  "sort.desc": "sort: title desc",
  "groupBy.by": "group: checklist",
  "groupBy.prefix": "group: stage",
  "groupBy.columns": "group: status\ncolumns: todo",
  "groupBy.tags": "group: tags\ncolumns: urgent",
  "groupBy.hideNone": "group: status\nnone: hide",
  "groupBy.property": "group: month(date)",
  "groups.limit": "limit: doing=2",
  "groups.latest": "latest: done=10",
  rowsBy: "rows: space",
};

/** Options only a TOML block (the current format) sets: the v1 `key: value` format is closed. */
const TOML_ONLY = new Set([
  "properties",
  "highlight",
  "tableColumns",
  "tableNarrow",
  "totals",
  "inputs",
  "formulas",
]);

const TOML_BLOCKS: Record<string, string> = {
  "sort.by": 'sort = "title"',
  "sort.desc": 'sort = "title desc"',
  "groupBy.by": 'group = "checklist"',
  "groupBy.prefix": 'group = "stage"',
  "groupBy.columns": 'group = "status"\ncolumns = ["todo"]',
  "groupBy.tags": 'group = "tags"\ncolumns = ["urgent"]',
  "groupBy.hideNone": 'group = "status"\nnone = "hide"',
  "groupBy.property": 'group = "month(date)"',
  "groups.limit": "[groups.doing]\nlimit = 2",
  "groups.latest": "[groups.done]\nlatest = 10",
  rowsBy: 'rows = "space"',
  tableColumns: 'table_columns = ["updated"]',
  tableNarrow: 'table_narrow = "stacked"',
  properties: 'properties = ["due"]',
  totals: 'totals = ["n = count()"]',
  inputs: 'inputs = ["rate | Rate | number | 5.4"]',
  formulas: 'inputs = ["rate | Rate | number | 5.4"]\nformulas = ["twice = rate * 2"]',
  highlight: '[[highlight]]\nwhen = "due<today"\ntone = "danger"\nlabel = "overdue"',
};

describe("docs/clients.md: view options", () => {
  const rows = table("View options");

  test("every view option has a row", () => {
    expect(
      rows.map(([option]) => quoted(option!)[0]).toSorted((a, b) => a!.localeCompare(b!)),
    ).toEqual(optionFields().toSorted((a, b) => a.localeCompare(b)));
  });

  test("a pad-view block sets each one with the key its row names", () => {
    for (const [option, , cell] of rows) {
      const field = quoted(option!)[0]!;
      if (refusal(cell!) || TOML_ONLY.has(field)) continue;
      const block = BLOCKS[field] ?? "";
      const blockKey = `${block.split("\n").at(-1)?.split(":")[0]}:`;
      expect([field, blockKey]).toEqual([field, quoted(cell!)[0] ?? "no key"]);
      const embed = readEmbed(`query: x\n${block}`)!;
      const [name, key] = field.split(".") as [string, string | undefined];
      const set = embedOptions(embed)[name];
      // `groups` is keyed by group: the field is in one of them.
      const fields = name === "groups" ? Object.values(set ?? {}) : [set];
      const has = fields.some(
        (f) => f !== undefined && (key === undefined || key in (f as object)),
      );
      expect([field, has]).toEqual([field, true]);
    }
  });

  test("a TOML pad-view block (unversioned default) sets every view option", () => {
    for (const [option, , cell] of rows) {
      const field = quoted(option!)[0]!;
      if (refusal(cell!)) continue;
      const toml = TOML_BLOCKS[field] ?? "";
      const parsed = parseComponentBlock("pad-view", undefined, `query = "x"\n${toml}`);
      expect([field, parsed.status]).toEqual([field, "ok"]);
      if (parsed.status !== "ok" || parsed.component.type !== "pad-view") continue;
      const [name, key] = field.split(".") as [string, string | undefined];
      const set = embedOptions(parsed.component.data)[name];
      const fields = name === "groups" ? Object.values(set ?? {}) : [set];
      const has = fields.some(
        (f) => f !== undefined && (key === undefined || key in (f as object)),
      );
      expect([field, has]).toEqual([field, true]);
    }
  });
});

test("the request log knows every `pad` command and MCP tool, and no other", () => {
  const named = (level: readonly Command.Command.Any[], group = ""): string[] =>
    level.flatMap((c) => [`${group}${c.name}`, ...named(subcommands(c), `${group}${c.name} `)]);
  expect<string[]>([...PAD_OPERATIONS].toSorted()).toEqual(named(commands).toSorted());
  expect<string[]>([...MCP_OPERATIONS].toSorted()).toEqual(Object.keys(Notes.tools).toSorted());
});

// A person reports a failure by the id on their screen, so no client may drop it. `Record` makes a
// client added to CLIENTS fail to compile until it is here.
describe("a failure of the server's shows its request's id", () => {
  const ID = "req-from-the-server";
  const failing = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json(
        { error: "internal", message: "Internal error" },
        { status: 500, headers: { [REQUEST_ID_HEADER]: ID } },
      ),
  });
  afterAll(() => failing.stop(true));

  const failureOf = <E>(call: Effect.Effect<unknown, E, Client>) =>
    Effect.runPromise(
      Effect.flip(call).pipe(
        Effect.provide(Client.layerWith({ url: failing.url.origin, author: "agent" })),
      ),
    );
  const shown: Record<(typeof CLIENTS)[number], () => Promise<string>> = {
    pwa: async () => explain(await answerOf(await fetch(failing.url)).catch((e: unknown) => e)),
    pad: async () => (await failureOf(Effect.flatMap(Client, (c) => c.tags()))).told,
    mcp: async () => {
      const call = Effect.flatMap(Client, (c) => reporting({ tags: () => c.tags() }).tags());
      return (await failureOf(call)).message;
    },
    raycast: async () => {
      const held = { access_token: "a", refresh_token: "r", client_id: "c", expires_at: Infinity };
      const auth = {
        read: async () => held,
        write: async () => {},
        clear: async () => {},
        signIn: async () => held,
      } as unknown as Auth;
      const error: unknown = await connect(failing.url.origin, auth)
        .request("/api/tags")
        .catch((e: unknown) => e);
      const { title, message } = describeError(error);
      return `${title} ${message ?? ""}`;
    },
  };

  test.each([...CLIENTS])("%s", async (client) => {
    expect(await shown[client]()).toContain(ID);
  });

  test("every connected app is one of the clients", () => {
    const apps = readdirSync(join(ROOT, "integrations/apps"));
    expect(apps.filter((app) => !(CLIENTS as readonly string[]).includes(app))).toEqual([]);
  });
});
