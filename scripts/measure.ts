#!/usr/bin/env bun
// What a change costs, to compare with the same run on `main` (.agents/skills/performance/SKILL.md):
//
//   bun run measure [<API path>...]
//   bun run measure --grow <API path>...
//
// Times reads of the API on the busy workspace's made-up notes, on a server of its own in memory,
// then sizes the PWA's JavaScript as it ships. The figures depend on the machine: only two runs on
// the same one, close together, say anything.
//
// `--grow` reads each path with few notes and then with ten times as many, and prints how many
// queries it took and how the database runs each one: a count that grows with the notes is a query
// in a loop, which a small workspace hides.
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { web } from "@scripts/builds";
import { warnIfBusy } from "@scripts/busy-machine";
import { seedBusy } from "@test/e2e/busy-seed";
import { apiOn, testServer } from "@test/support";

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const FEW = 200;
const args = process.argv.slice(2);
const grow = args.includes("--grow");
const paths = args.filter((arg) => arg !== "--grow");
// Growing looks for ten times the cost, not a tenth of it, and on paths that may take a second.
const [WARM_UP, RUNS] = grow ? [5, 20] : [20, 100];
if (paths.some((path) => !path.startsWith("/api/")) || (grow && !paths.length)) {
  console.error(
    "Usage: bun run measure [</api/path>...]\n       bun run measure --grow </api/path>...",
  );
  process.exit(2);
}

/** How long `path` takes, once warm, and the size of its answer. */
async function timesOf(url: URL, path: string) {
  const times: number[] = [];
  let bytes = 0;
  for (let run = -WARM_UP; run < RUNS; run++) {
    const started = performance.now();
    const res = await fetch(new URL(path, url));
    bytes = (await res.arrayBuffer()).byteLength;
    if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
    if (run >= 0) times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  const at = (share: number) => `${times[Math.floor(RUNS * share)]!.toFixed(2)} ms`;
  return `median ${at(0.5)}, p95 ${at(0.95)}, ${bytes} B`;
}

/** What one read of `path` asks of the database: each statement, as many times as it ran. */
async function queriesOf(url: URL, path: string) {
  const ran: { db: Database; sql: string }[] = [];
  // oxlint-disable-next-line typescript/unbound-method -- called below on the database it was called on
  const query = Database.prototype.query;
  Database.prototype.query = function (this: Database, sql: string) {
    ran.push({ db: this, sql });
    return query.call(this, sql);
  } as typeof query;
  try {
    await (await fetch(new URL(path, url))).arrayBuffer();
  } finally {
    Database.prototype.query = query;
  }
  if (!ran.length) throw new Error(`${path}: no query seen, so the count would say nothing`);
  return ran;
}

await warnIfBusy();
if (grow) {
  for (const size of [FEW, FEW * 10]) {
    const server = await testServer();
    try {
      const api = apiOn(server.url);
      // Each links to the one before and to one that isn't there, and has a tag and a task.
      for (let i = 0; i < size; i++)
        await api("POST", "/api/notes", {
          title: `Note ${i}`,
          body: `- [ ] After [[Note ${i - 1}]] and [[Missing ${i}]]`,
          tags: ["task", `topic-${i % 50}`],
        });
      for (const path of paths) {
        const ran = await queriesOf(server.url, path);
        console.log(
          `${size} notes, ${path}: ${await timesOf(server.url, path)}, ${ran.length} queries`,
        );
        if (size === FEW) continue;
        for (const [sql, runs] of Map.groupBy(ran, (one) => one.sql)) {
          console.log(`\n  ${runs.length}x ${sql.replace(/\s+/g, " ").trim()}`);
          const plan = runs[0]!.db.query<{ detail: string }, []>(`EXPLAIN QUERY PLAN ${sql}`).all();
          for (const { detail } of plan) console.log(`     ${detail}`);
        }
      }
    } finally {
      await server.stop();
    }
  }
  process.exit();
}
if (!paths.length)
  paths.push("/api/notes", "/api/notes?q=%23task", "/api/tags", "/api/properties", "/api/views");

const server = await testServer();
const dir = mkdtempSync(join(tmpdir(), "pad-measure-"));
try {
  await seedBusy(apiOn(server.url));
  for (const path of paths) console.log(`${path}: ${await timesOf(server.url, path)}`);
  const build = await Bun.build({ ...web(dir), metafile: true });
  let total = 0;
  let first = 0;
  for (const [file, out] of Object.entries(build.metafile?.outputs ?? {})) {
    if (!file.endsWith(".js")) continue;
    const size = gzipSync(await Bun.file(join(dir, file)).bytes()).byteLength;
    total += size;
    if (Object.keys(out.inputs).some((input) => input.endsWith("src/app/ui/main.tsx")))
      first = size;
  }
  console.log(`PWA JavaScript, gzipped: ${kb(first)} at first, ${kb(total)} in all`);
  console.log("Alone, these say nothing: run it in a worktree of `main` too, and report both.");
} finally {
  rmSync(dir, { recursive: true, force: true });
  await server.stop();
}
