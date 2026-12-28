// What ships is tied to Bun only where it is written down here. A standard or a `node:` module works
// in more places, so a new tie needs a reason, and one that goes leaves the list.
//
// It reads APIs and packages by name. It doesn't see what the bundler does (`with { type: "file" }`,
// a page imported as HTML) or `import.meta.dir`, and trying another runtime is still the only proof.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { propertyReads } from "@test/property-reads";
import { ROOT } from "@test/support";
import { Glob } from "bun";
import { parseSync } from "oxc-parser";

/** Each API only Bun has, with what does the same elsewhere, or what Bun's saves us. */
const INSTEAD: Record<string, string> = {
  "@effect/platform-bun": "@effect/platform-node, with the same services",
  "@effect/sql-sqlite-bun": "@effect/sql-sqlite-node, with the same client",
  "Bun.$": "node:child_process",
  "Bun.CryptoHasher": "crypto.subtle.digest, or node:crypto for a part at a time",
  "Bun.Image": "saves a package with a native part: another runtime needs one",
  "Bun.S3Client": "saves a package that signs S3 requests: another runtime needs one",
  "Bun.YAML": "saves a YAML parser: another runtime needs one",
  "Bun.deepEquals": "isDeepStrictEqual in node:util",
  "Bun.file": "node:fs/promises",
  "Bun.gunzipSync": "node:zlib, or DecompressionStream",
  "Bun.gzipSync": "node:zlib, or CompressionStream",
  "Bun.main": "process.argv[1]",
  "Bun.password": "argon2 in node:crypto, writing the same text for the hashes already saved",
  "Bun.serve": "node:http",
  "Bun.spawn": "node:child_process",
  "Bun.spawnSync": "node:child_process",
  "Bun.stderr": "process.stderr",
  "Bun.stdin": "process.stdin",
  "Bun.stdout": "process.stdout",
  "Bun.which": "a search through PATH of our own",
  "Bun.write": "node:fs/promises",
};

/** The files of what ships that use one. Adding to it says why in the pull request. */
const TIED: Record<string, string[]> = {
  "integrations/agents/adapters/claude-code.ts": ["Bun.deepEquals"],
  "integrations/agents/install.ts": ["Bun.$", "Bun.which"],
  "integrations/agents/setup/formats.ts": ["Bun.deepEquals"],
  "integrations/agents/setup/wiring.ts": ["Bun.spawn", "Bun.spawnSync"],
  "src/app/server/commands.ts": ["@effect/platform-bun"],
  "src/app/server/pages.ts": ["Bun.file"],
  "src/app/server/pwa-build.ts": ["Bun.spawn"],
  "src/app/server/serve.ts": ["@effect/platform-bun"],
  "src/app/storage/sqlite.ts": ["@effect/sql-sqlite-bun"],
  "src/cli.ts": ["@effect/platform-bun"],
  "src/cli/browser-login.ts": ["Bun.serve"],
  "src/cli/commands/connection.ts": ["Bun.spawn"],
  "src/cli/commands/files.ts": ["Bun.CryptoHasher", "Bun.file", "Bun.stdout", "Bun.write"],
  "src/cli/commands/notes.ts": ["Bun.file", "Bun.spawn", "Bun.write"],
  "src/cli/commands/transfer.ts": ["Bun.file", "Bun.stdin", "Bun.write"],
  "src/cli/program.ts": ["Bun.main", "Bun.which"],
  "src/cli/root.ts": ["Bun.file", "Bun.stdin"],
  "src/mcp.ts": ["@effect/platform-bun"],
  "src/mcp/stdio.ts": ["@effect/platform-bun"],
  "src/modules/access/server/auth.ts": ["Bun.password"],
  "src/modules/data/server/backups.ts": ["Bun.gunzipSync", "Bun.gzipSync"],
  "src/modules/files/server/images/convert.ts": ["Bun.Image"],
  "src/modules/files/server/images/image-command.ts": [
    "Bun.stderr",
    "Bun.stdin",
    "Bun.stdout",
    "Bun.write",
  ],
  "src/modules/files/server/images/image-process.ts": ["Bun.spawn"],
  "src/shared/server/bucket.ts": ["Bun.S3Client"],
  "src/shared/server/yaml.ts": ["Bun.YAML"],
};

/** What `source` uses that only Bun has: its APIs, however taken, and the packages made for it. */
function tiesOf(path: string, source: string): string[] {
  const apis = propertyReads(path, source)
    .filter((read) => /^Bun\b/.test(read))
    .map((read) => read.split(".").slice(0, 2).join("."));
  const { staticImports, dynamicImports, staticExports } = parseSync(path, source).module;
  const packages = [
    ...staticImports
      .filter(({ entries }) => entries.length === 0 || entries.some((entry) => !entry.isType))
      .map(({ moduleRequest }) => moduleRequest.value),
    ...staticExports.flatMap(({ entries }) =>
      entries.flatMap((entry) =>
        entry.moduleRequest && !entry.isType ? [entry.moduleRequest.value] : [],
      ),
    ),
    ...dynamicImports.map(({ moduleRequest }) =>
      source.slice(moduleRequest.start, moduleRequest.end).replace(/^["'`]|["'`]$/g, ""),
    ),
  ].flatMap((from) => /^(?:bun:[\w/-]+|@effect\/[\w-]+-bun(?=\/|$))/.exec(from)?.[0] ?? []);
  return [...new Set([...apis, ...packages])].toSorted();
}

test("what ships uses an API that only Bun has where it is written down, and nowhere else", () => {
  const files = ["src/**/*.{ts,tsx}", "integrations/**/*.{ts,tsx}"]
    .flatMap((glob) => [...new Glob(glob).scanSync({ cwd: ROOT })])
    .filter((file) => !/(^|\/)(node_modules|dist)\//.test(file))
    .toSorted();
  const found = new Map(
    files.map((file) => [file, tiesOf(file, readFileSync(join(ROOT, file), "utf8"))]),
  );
  const added = files.flatMap((file) =>
    found
      .get(file)!
      .filter((api) => !TIED[file]?.includes(api))
      .map((api) => `${file} uses ${api}. Elsewhere: ${INSTEAD[api] ?? "say it in INSTEAD"}`),
  );
  expect(added).toEqual([]);
  const gone = Object.entries(TIED).flatMap(([file, apis]) =>
    apis.filter((api) => !found.get(file)?.includes(api)).map((api) => `${file}: ${api}`),
  );
  expect(gone, "no longer used: take it off TIED").toEqual([]);
  expect(Object.keys(INSTEAD).toSorted()).toEqual(
    [...new Set(Object.values(TIED).flat())].toSorted(),
  );
});

test("an API of Bun is seen however it is taken, and a type or a comment isn't one", () => {
  for (const [source, ties] of [
    ["await Bun.file(path).text()", ["Bun.file"]],
    ['import { $ } from "bun"; await $`ls`;', ["Bun.$"]],
    ['import { Database } from "bun:sqlite"; new Database();', ["bun:sqlite"]],
    ['const { Database } = await import("bun:sqlite");', ["bun:sqlite"]],
    ['export { Database } from "bun:sqlite";', ["bun:sqlite"]],
    ['import * as Stdio from "@effect/platform-bun/BunStdio";', ["@effect/platform-bun"]],
    ['import type { Server } from "bun"; // Bun.serve', []],
    ['import type { Database } from "bun:sqlite";', []],
    ['import { readFile } from "node:fs/promises";', []],
  ] as const)
    expect([source, tiesOf("x.ts", source)]).toEqual([source, [...ties]]);
});
