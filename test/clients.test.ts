// docs/clients.md is the contract that every client can do the same across the API: each endpoint
// in openapi.json reaches the PWA, `pad` and MCP, and each view option a `pad-view` block, or the
// doc says why not. This test keeps the doc and the code from drifting apart.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "@test/support";
import type * as Command from "effect/cli/Command";
import type * as HelpDoc from "effect/cli/HelpDoc";

import { commands } from "@/cli/commands/all";
import { Notes } from "@/mcp/tools";
import { openapi } from "@/server/docs/openapi";
import { parseComponentBlock } from "@/shared/components";
import { GROUP_BY_SHAPES, GroupRulesOption, KnownViewOptions, SortOption } from "@/shared/domain";
import { embedOptions, readEmbed } from "@/shared/embeds";

const doc = readFileSync(join(ROOT, "docs/clients.md"), "utf8");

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

  test("each row names a PWA place, a pad command and an MCP tool that exist, or says why not", () => {
    const tools = new Set(Object.keys(Notes.tools));
    for (const { heading, row } of rows) {
      const [feature, , pwa, pad, mcp] = row;
      expect([heading, feature, pwa]).toEqual([heading, feature, expect.stringMatching(/\S/)]);
      if (pwa!.startsWith("**No**"))
        expect([heading, feature, "PWA", refusal(pwa!)]).toEqual([heading, feature, "PWA", true]);
      for (const [client, cell, exists] of [
        ["pad", pad!, isPadCommand],
        ["MCP", mcp!, (name: string) => tools.has(name)],
      ] as const) {
        const named = quoted(cell);
        expect([heading, feature, client, named.length > 0 || refusal(cell)]).toEqual([
          heading,
          feature,
          client,
          true,
        ]);
        if (!refusal(cell))
          for (const name of named)
            expect([heading, feature, name, exists(name)]).toEqual([heading, feature, name, true]);
      }
    }
  });

  test("the program's own commands exist, and say why no other client has them", () => {
    const own = table("The program itself");
    expect(own.length).toBeGreaterThan(0);
    for (const [feature, pwa, pad, mcp] of own) {
      for (const cell of [pwa, mcp]) expect([feature, refusal(cell!)]).toEqual([feature, true]);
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
