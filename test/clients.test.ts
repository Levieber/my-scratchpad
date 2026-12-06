// docs/clients.md is the contract that every client can do the same with views: each view
// endpoint reaches the PWA, `pad` and MCP, and each view option a `pad-view` block, or the doc
// says why not. This test keeps the doc and the code from drifting apart.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT, testServer } from "@test/support";
import type * as Command from "effect/cli/Command";

import { commands } from "@/cli/commands/all";
import { Notes } from "@/mcp/tools";
import { GROUP_BY_SHAPES, KnownViewOptions, SortOption } from "@/shared/domain";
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

/** Whether `pad <words>` is a command: each word a name or alias under the one before. */
function isPadCommand(line: string) {
  const [first, ...words] = line.split(" ");
  if (first !== "pad") return false;
  let level: readonly Command.Command.Any[] = commands;
  for (const word of words) {
    const found = level.find((c) => c.name === word || c.alias === word);
    if (!found) return false;
    level = subcommands(found);
  }
  return true;
}

describe("docs/clients.md: views", () => {
  const rows = table("Views");

  test("every view endpoint has a row", async () => {
    const server = await testServer();
    try {
      const openapi = (await (await fetch(new URL("/openapi.json", server.url))).json()) as {
        paths: Record<string, Record<string, unknown>>;
      };
      const endpoints = Object.entries(openapi.paths)
        .filter(([path]) => path.includes("/views"))
        .flatMap(([path, ops]) =>
          Object.keys(ops)
            .filter((method) => method !== "parameters")
            .map((method) => `${method.toUpperCase()} ${path}`),
        );
      expect(
        rows.map(([, api]) => quoted(api!)[0]).toSorted((a, b) => a!.localeCompare(b!)),
      ).toEqual(endpoints.toSorted((a, b) => a.localeCompare(b)));
    } finally {
      await server.stop();
    }
  });

  test("each row names a pad command and an MCP tool that exist, or says why not", () => {
    const tools = new Set(Object.keys(Notes.tools));
    for (const [feature, , pwa, pad, mcp] of rows) {
      expect([feature, pwa]).toEqual([feature, expect.stringMatching(/\S/)]);
      for (const [client, cell, exists] of [
        ["pad", pad!, isPadCommand],
        ["MCP", mcp!, (name: string) => tools.has(name)],
      ] as const) {
        const named = quoted(cell);
        expect([feature, client, named.length > 0 || refusal(cell)]).toEqual([
          feature,
          client,
          true,
        ]);
        if (!refusal(cell))
          for (const name of named)
            expect([feature, name, exists(name)]).toEqual([feature, name, true]);
      }
    }
  });
});

/** Every field of every view option this version knows, as `option.field`. */
function optionFields() {
  const shapes: Record<string, readonly { fields: Record<string, unknown> }[]> = {
    sort: [SortOption],
    groupBy: GROUP_BY_SHAPES,
  };
  return Object.keys(KnownViewOptions.fields).flatMap((option) => {
    const known = shapes[option];
    if (!known) return [option];
    return [...new Set(known.flatMap((shape) => Object.keys(shape.fields)))].map(
      (field) => `${option}.${field}`,
    );
  });
}

/** A block that sets each option field, with the key the doc says sets it. */
const BLOCKS: Record<string, { key: string; block: string }> = {
  "sort.by": { key: "sort:", block: "sort: title" },
  "sort.desc": { key: "sort:", block: "sort: title desc" },
  "groupBy.by": { key: "group:", block: "group: checklist" },
  "groupBy.prefix": { key: "group:", block: "group: stage" },
  "groupBy.columns": { key: "columns:", block: "group: status\ncolumns: todo" },
  "groupBy.tags": { key: "columns:", block: "group: tags\ncolumns: urgent" },
  "groupBy.hideNone": { key: "none:", block: "group: status\nnone: hide" },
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
      if (refusal(cell!)) continue;
      const example = BLOCKS[field];
      expect([field, example?.key]).toEqual([field, quoted(cell!)[0]]);
      const embed = readEmbed(`query: x\n${example!.block}`)!;
      const [name, key] = field.split(".") as [string, string];
      const set = (embedOptions(embed) as Record<string, Record<string, unknown> | undefined>)[
        name
      ];
      expect([field, set && key in set]).toEqual([field, true]);
    }
  });
});
