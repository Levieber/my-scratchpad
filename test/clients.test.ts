// contracts/clients.toml and contracts/view-options.toml promise that every client can do the same
// across the API: each endpoint in openapi.json reaches the PWA, `pad`, MCP and Raycast, and each
// view option a `pad-view` block, or they say why not. This test keeps them and the code together.
import { afterAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  type Auth,
  connect,
  createApi,
  describeError,
} from "@integrations/apps/raycast/src/helpers/client";
import { type Cell, clients, viewOptions } from "@test/contracts";
import { isPadCommand, subcommands } from "@test/pad-commands";
import { pwaFiles } from "@test/pwa-files";
import { ROOT } from "@test/support";
import type * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { listPath } from "@/app/ui/helpers/api-query";
import { commands } from "@/cli/commands/all";
import { Client } from "@/client/client";
import { reporting } from "@/mcp/calls";
import { Notes } from "@/mcp/tools";
import {
  COMPONENT_DOCS,
  COMPONENT_NAMES,
  parseComponentBlock,
} from "@/modules/blocks/domain/components";
import { embedOptions, readEmbed } from "@/modules/blocks/domain/embeds";
import { openapi } from "@/modules/docs/server/api/openapi";
import { SPECIAL_TAGS } from "@/modules/properties/domain/special-tags";
import {
  GROUP_BY_SHAPES,
  GroupRulesOption,
  KnownViewOptions,
  type Note,
  SortOption,
} from "@/shared/domain/domain";
import {
  CLIENTS,
  MCP_OPERATIONS,
  PAD_OPERATIONS,
  REQUEST_ID_HEADER,
} from "@/shared/domain/operations";
import { isAppAddress } from "@/shared/domain/pages";
import { en } from "@/shared/i18n";
import { answerOf, explain } from "@/shared/ui/helpers/api-error";

const raycastApiSource = readFileSync(
  join(ROOT, "integrations/apps/raycast/src/helpers/api.ts"),
  "utf8",
);
const raycastClientSource = readFileSync(
  join(ROOT, "integrations/apps/raycast/src/helpers/client.ts"),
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
      .replace(/\/parts\/\$\{[^}]+\}$/, "/parts/{part}")
      .replace(/^\/api\/backups\/\$\{[^}]+\}$/, "/api/backups/{name}")
      .replace(/^\/api\/components\/\$\{[^}]+\}\/previews$/, "/api/components/{name}/previews")
      .replace(/^\/api\/docs\/\$\{[^}]+\}$/, "/api/docs/{name}")
      .replace(/\/\$\{[^}]+\}/g, "/{id}");

  for (const rel of [
    "src/app/ui/helpers/api.ts",
    "src/app/ui/helpers/api-access.ts",
    "src/modules/docs/ui/helpers/api-docs.ts",
    "src/modules/data/ui/helpers/api-data.ts",
    "src/modules/files/ui/helpers/api-files.ts",
  ]) {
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
      ["filePath(", "GET /api/files/{id}"],
    ] as const) {
      if (src.includes(helper)) found.add(endpoint);
    }
  }
  const sharedSrc = readFileSync(
    join(ROOT, "src/modules/sharing/ui/helpers/shared-note.ts"),
    "utf8",
  );
  for (const m of sharedSrc.matchAll(/fetch\(\s*`(\/api\/[^`]+)`/g))
    found.add(`GET ${normalize(m[1]!)}`);
  const backupsSrc = readFileSync(
    join(ROOT, "src/modules/data/ui/components/backup-days.tsx"),
    "utf8",
  );
  for (const m of backupsSrc.matchAll(/href: `(\/api\/[^`]+)`/g))
    found.add(`GET ${normalize(m[1]!)}`);
  return found;
}

/** Every string value in `en.web`; `unused-text.test.ts` holds that live PWA code reads each one. */
function pwaLabels(): Set<string> {
  const found = new Set<string>();
  const walk = (value: unknown) => {
    if (typeof value === "string") found.add(value);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(en.web);
  return found;
}

const PWA_LABELS = pwaLabels();
const PWA_SOURCES = pwaFiles().map((rel) => [rel, readFileSync(join(ROOT, rel), "utf8")] as const);
const PWA_SOURCE = PWA_SOURCES.map(([, src]) => src).join("\n");
const PWA_COMPONENT_FIELDS = new Set(
  COMPONENT_DOCS.flatMap((doc) => doc.fields.map((field) => field.name)),
);
const PWA_LIST_PARAMS = new Set(
  new URLSearchParams(
    listPath({ pages: true, space: "s", sort: "title", q: "x", parent: "p", records: true }).split(
      "?",
    )[1],
  ).keys(),
);

/** Whether a backticked PWA token names a live route, component, field, special tag, param or symbol. */
function isPwaToken(token: string): boolean {
  if (token.startsWith("/")) {
    const [sample = ""] = token.replace("<token>", "tok").split("#");
    return sample !== "" && isAppAddress(sample);
  }
  if ((COMPONENT_NAMES as readonly string[]).includes(token)) return true;
  if (PWA_COMPONENT_FIELDS.has(token)) return true;
  if (token in SPECIAL_TAGS) return true;
  if (token.includes("=")) {
    const parts = token.split("=");
    if (parts.length !== 2) return false;
    const [param, value] = parts as [string, string];
    if (!PWA_LIST_PARAMS.has(param)) return false;
    return !value || listPath({ [param]: value === "true" ? true : value }).includes(token);
  }
  if (/^[a-zA-Z_$]\w*$/.test(token))
    return new RegExp(`\\bexport\\s+(?:async\\s+)?(?:function|const|class)\\s+${token}\\b`).test(
      PWA_SOURCE,
    );
  return false;
}

const doubleQuoted = (text: string) => [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);

/** What is wrong in a PWA cell: missing references, unknown labels/tokens, or unquoted labels. */
function pwaProblems(text: string): string[] {
  const labels = doubleQuoted(text);
  const tokens = quoted(text);
  const prose = text.replace(/"[^"]*"/g, "").replace(/`[^`]*`/g, "");
  return [
    ...(labels.length === 0 && tokens.length === 0
      ? ["names no quoted UI label or code token"]
      : []),
    ...labels
      .filter((label) => !PWA_LABELS.has(label))
      .map((label) => `unknown UI label "${label}"`),
    ...tokens.filter((token) => !isPwaToken(token)).map((token) => `unknown token \`${token}\``),
    ...[...prose.matchAll(/\b[A-Z][a-z]\w*/g)].map(
      ([word]) => `unquoted capitalized word "${word}" (quote UI labels so this test checks them)`,
    ),
  ];
}

/** Checks `pad-view` block keys mentioned by the views' features parse cleanly in v1 and TOML blocks. */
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
    .replace(/\/revisions\/[^/]+$/, "/revisions/{rev}")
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
    appendNote: () => api.appendNote("n1", "z"),
    deleteNote: () => api.deleteNote(note),
    restoreNote: () => api.restoreNote("n1"),
    previewLinkRename: () => api.previewLinkRename("n1", "Old"),
    renameLinks: () => api.renameLinks(note, "Old"),
    listPins: () => api.listPins(),
    pinNote: () => api.pinNote("n1"),
    unpinNote: () => api.unpinNote("n1"),
    listTemplates: () => api.listTemplates(),
    listRevisions: () => api.listRevisions("n1"),
    getRevision: () => api.getRevision("n1", 1),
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

const quoted = (text: string) => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);

/** The names in backticks of what does it in a client: none when it can't. */
const namesIn = (cell: Cell) => (typeof cell === "string" ? quoted(cell) : []);
const refused = (cell: Cell) => typeof cell !== "string";

const allOpenApiEndpoints = () =>
  Object.entries(openapi.paths)
    .flatMap(([path, ops]) =>
      Object.keys(ops)
        .filter((method) => method !== "parameters")
        .map((method) => `${method.toUpperCase()} ${path}`),
    )
    .toSorted((a, b) => a.localeCompare(b));

describe("contracts/clients.toml: API parity", () => {
  const { feature: features, program } = clients();

  test("every endpoint in openapi.json has a feature, and every feature names real endpoints", () => {
    const documented = new Set(features.flatMap(({ api }) => api));
    const names = features.map(({ area, name }) => `${area}: ${name}`);
    expect([...documented].toSorted((a, b) => a.localeCompare(b))).toEqual(allOpenApiEndpoints());
    expect(names.length).toBe(new Set(names).size);
  });

  test("each feature names a pad command, an MCP tool and a Raycast method that exist, or says why not", async () => {
    const tools = new Set(Object.keys(Notes.tools));
    const raycast = await raycastEndpoints();
    for (const { area, name: feature, api, ...cells } of features) {
      const endpoints = new Set<string>(api);
      for (const [client, exists] of [
        ["pad", isPadCommand],
        ["mcp", (name: string) => tools.has(name)],
        ["raycast", (name: string) => raycast.has(name) || raycastUsesOAuthHelper(name)],
      ] as const) {
        const cell = cells[client];
        const names = namesIn(cell);
        const told = [area, feature, client];
        expect([...told, names.length > 0 || refused(cell)]).toEqual([...told, true]);
        for (const name of names) {
          expect([...told, name, exists(name)]).toEqual([...told, name, true]);
          if (client === "raycast" && raycast.has(name))
            expect([...told, name, endpoints.has(raycast.get(name)!)]).toEqual([
              ...told,
              name,
              true,
            ]);
        }
      }
    }
  });

  test("every Raycast API method is in a feature", async () => {
    const raycast = await raycastEndpoints();
    const documented = new Set(
      features
        .flatMap((feature) => namesIn(feature.raycast))
        .filter((name) => !RAYCAST_OAUTH_HELPERS.has(name)),
    );
    expect([...documented].toSorted()).toEqual([...raycast.keys()].toSorted());
  });

  test("the PWA check catches missing, unknown and unquoted controls", () => {
    expect(pwaProblems("editor saves, checkboxes, Move under page")).toEqual([
      "names no quoted UI label or code token",
      expect.stringContaining('unquoted capitalized word "Move"'),
    ]);
    expect(pwaProblems('autosave in "Write", Move under page')).toEqual([
      expect.stringContaining('unquoted capitalized word "Move"'),
    ]);
    expect(pwaProblems('autosave in "Write", "Move under page"')).toEqual([
      'unknown UI label "Move under page"',
    ]);
    expect(pwaProblems("`/nowhere`, `pad-nope`, `useNope`, `bogus=1`")).toEqual([
      "unknown token `/nowhere`",
      "unknown token `pad-nope`",
      "unknown token `useNope`",
      "unknown token `bogus=1`",
    ]);
    expect(pwaProblems('"Account & access" › "Devices" (`/account/devices`): "Sign out"')).toEqual(
      [],
    );
  });

  test("what the PWA does matches its real controls, routes, components and API calls", () => {
    const live = pwaEndpoints();
    expect(live.size).toBeGreaterThan(0);
    const pwaCalled = new Set(
      features.filter(({ pwa }) => !refused(pwa)).flatMap(({ api }) => api),
    );
    expect([...live].toSorted((a, b) => a.localeCompare(b))).toEqual(
      [...pwaCalled].toSorted((a, b) => a.localeCompare(b)),
    );
    for (const { area, name: feature, pwa } of features) {
      if (refused(pwa)) continue;
      expect([area, feature, pwaProblems(pwa)]).toEqual([area, feature, []]);
    }
  });

  test("every PWA api/accessApi method is referenced outside api.ts and api-access.ts", () => {
    const apiFiles = ["src/app/ui/helpers/api.ts", "src/app/ui/helpers/api-access.ts"];
    const methods = apiFiles.flatMap((rel) =>
      [
        ...readFileSync(join(ROOT, rel), "utf8").matchAll(/^  ([a-zA-Z]\w*):\s*(?:async\s*)?\(/gm),
      ].map((m) => m[1]!),
    );
    expect(methods.length).toBeGreaterThan(0);
    const corpus = PWA_SOURCES.filter(([rel]) => !apiFiles.includes(rel))
      .map(([, src]) => src)
      .join("\n");
    const unused = methods.filter((name) => !new RegExp(`\\.${name}\\b`).test(corpus));
    expect(unused).toEqual([]);
  });

  test("a feature of the views, and no other, says what a pad-view block does, with keys that parse", () => {
    for (const { area, name: feature, block } of features) {
      expect([feature, block !== undefined]).toEqual([feature, area === "Views"]);
      if (block === undefined) continue;
      expect([feature, block]).toEqual([feature, expect.stringMatching(/^n\/a\b/)]);
      for (const key of quoted(block)) {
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
    for (const { name: feature, pwa, pad, mcp, raycast } of program) {
      expect([feature, [pwa, mcp, raycast].every(refused)]).toEqual([feature, true]);
      const names = namesIn(pad);
      expect([feature, names.length > 0]).toEqual([feature, true]);
      for (const name of names)
        expect([feature, name, isPadCommand(name)]).toEqual([feature, name, true]);
    }
  });

  test("no feature counts as in pad because `pad api` reaches its endpoint", () => {
    for (const { name: feature, pad } of features)
      expect([feature, namesIn(pad).some((name) => /^pad api\b/.test(name))]).toEqual([
        feature,
        false,
      ]);
  });

  test("every MCP tool is in a feature", () => {
    const documentedTools = new Set(features.flatMap(({ mcp }) => namesIn(mcp)));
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

/** A block that sets each option field; its last line's key is the one the contract names. */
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

describe("contracts/view-options.toml", () => {
  const options = viewOptions();

  test("every view option has an entry", () => {
    expect(options.map(({ name }) => name).toSorted((a, b) => a.localeCompare(b))).toEqual(
      optionFields().toSorted((a, b) => a.localeCompare(b)),
    );
  });

  test("each view option names real PWA control labels", () => {
    for (const { name: field, pwa } of options) {
      if (refused(pwa)) continue;
      expect([field, pwaProblems(pwa)]).toEqual([field, []]);
    }
  });

  test("a pad-view block sets each one with the key its entry names", () => {
    for (const { name: field, block: told } of options) {
      if (refused(told) || TOML_ONLY.has(field)) continue;
      const block = BLOCKS[field] ?? "";
      const blockKey = `${block.split("\n").at(-1)?.split(":")[0]}:`;
      expect([field, blockKey]).toEqual([field, told]);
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
    for (const { name: field, block: told } of options) {
      if (refused(told)) continue;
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
