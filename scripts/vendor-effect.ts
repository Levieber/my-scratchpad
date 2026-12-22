#!/usr/bin/env bun
// Replaces repos/effect/ with the source of the Effect release this repo uses (repos/README.md):
//
//   bun run vendor:effect
//
// Keeps what is read to learn Effect. Left out: manifests and lockfiles, which GitHub would scan as
// ours and open pull requests for; Effect's instructions to its own contributors' agents, which ours
// would follow; and the packages this repo doesn't use.
import { cpSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import manifest from "../package.json";

const TARGET = join(import.meta.dir, "..", "repos", "effect");
const KEPT = [
  "LICENSE",
  "README.md",
  "LLMS.md",
  "MIGRATION.md",
  "ai-docs",
  "migration",
  "packages/effect",
  "packages/platform/bun",
  "packages/platform/node-shared",
  "packages/sql/sqlite-bun",
];
const LEFT_OUT = new Set([
  "node_modules",
  "benchmark",
  "runtimeperf",
  "typeperf",
  "typetest",
  "fixtures",
  "AGENTS.md",
  "CLAUDE.md",
  "CHANGELOG.md",
]);
/** Source and prose: what is left is configuration and test data. */
const READABLE = /(?:^LICENSE|\.(?:md|ts|tsx|mts))$/;

const version = manifest.dependencies.effect;
const url = `https://codeload.github.com/Effect-TS/effect/tar.gz/refs/tags/effect@${version}`;
const dir = mkdtempSync(join(tmpdir(), "pad-effect-"));
try {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url}: ${res.status}`);
  const tar = Bun.spawnSync(["tar", "xz", "-C", dir, "--strip-components=1"], {
    stdin: await res.bytes(),
  });
  if (tar.exitCode !== 0) throw new Error(`tar: ${tar.stderr.toString().trim()}`);

  // Only now: a download that fails leaves the copy as it was.
  rmSync(TARGET, { recursive: true, force: true });
  for (const path of KEPT)
    cpSync(join(dir, path), join(TARGET, path), {
      recursive: true,
      filter: (from) => {
        const name = basename(from);
        if (name.startsWith(".") || LEFT_OUT.has(name)) return false;
        return READABLE.test(name) || statSync(from).isDirectory();
      },
    });
  writeFileSync(join(TARGET, "VERSION"), `${version}\n`);
  console.log(`repos/effect is effect@${version}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
