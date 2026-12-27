#!/usr/bin/env bun
// What a change costs, to compare with the same run on `main` (.agents/skills/performance/SKILL.md):
//
//   bun run measure [<API path>...]
//   bun run measure --grow [--notes=<n>] [--accounts=<n>] [--like=<shape>] <API path>...
//   pad export - | bun run measure --describe
//
// Times reads of the API on the busy workspace's made-up notes, on a server of its own in memory,
// then sizes the PWA's JavaScript as it ships. The figures depend on the machine: only two runs on
// the same one, close together, say anything.
//
// `--grow` reads each path with few notes and then with ten times as many, and prints how many
// queries it took and how the database runs each one: a count that grows with the notes is a query
// in a loop, which a small workspace hides. `--notes` is the larger of the two, 2,000 unless said,
// to see how a workspace bigger than today's will be. Last, it reads them again beside other
// accounts with as many notes each (`--accounts` counts them all, 2 unless said): what other people
// keep should cost this one nothing.
//
// `--describe` reads an export and prints the shape of its notes, in numbers alone, for `--like`:
// the made-up notes are then as many, as long and as linked as someone's real ones.
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";

import { web } from "@scripts/builds";
import { warnIfBusy } from "@scripts/busy-machine";
import { addNotes, NoteShape, PLAIN, shapeOf } from "@scripts/note-shape";
import { seedBusy } from "@test/e2e/busy-seed";
import { apiOn, testServer, type TestServer } from "@test/support";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { Store } from "@/app/storage/store";
import { hashOpaqueToken } from "@/modules/access/server/auth";
import { MEMBER_ROLE_ID } from "@/modules/access/storage/users";
import { parseArchive } from "@/modules/data/domain/archive";

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const { values, positionals: paths } = parseArgs({
  args: process.argv.slice(2),
  options: {
    grow: { type: "boolean", default: false },
    notes: { type: "string" },
    accounts: { type: "string" },
    like: { type: "string" },
    describe: { type: "boolean", default: false },
  },
  allowPositionals: true,
});
const { grow } = values;
if (values.describe) {
  const parsed = parseArchive(await Bun.stdin.json());
  if (!parsed.ok) throw new Error("That isn't what `pad export` writes");
  console.log(JSON.stringify(shapeOf(parsed.archive)));
  process.exit();
}
const shape =
  values.like === undefined
    ? PLAIN
    : Schema.decodeUnknownSync(Schema.fromJsonString(NoteShape))(values.like);
const many = Number(values.notes ?? shape.notes);
const accounts = Number(values.accounts ?? 2);
const sized = [values.notes, values.accounts, values.like].some((value) => value !== undefined);
const usable = Number.isInteger(many) && many >= 10 && Number.isInteger(accounts) && accounts >= 1;
// Growing looks for ten times the cost, not a tenth of it, and on paths that may take a second.
const [WARM_UP, RUNS] = grow ? [5, 20] : [20, 100];
if (paths.some((path) => !path.startsWith("/api/")) || (grow ? !paths.length || !usable : sized)) {
  console.error(
    [
      "Usage: bun run measure [</api/path>...]",
      "       bun run measure --grow [--notes=<10 or more>] [--accounts=<1 or more>] [--like=<shape>] </api/path>...",
      "       pad export - | bun run measure --describe     prints a shape, for --like",
    ].join("\n"),
  );
  process.exit(2);
}

// Signed in, as people are: a server that asks for no token gives every write to its one account.
const TOKEN = crypto.randomUUID();
const OWNER = { authorization: `Bearer ${TOKEN}` };

/** How long `path` takes, once warm, and the size of its answer. */
async function timesOf(url: URL, path: string) {
  const times: number[] = [];
  let bytes = 0;
  for (let run = -WARM_UP; run < RUNS; run++) {
    const started = performance.now();
    const res = await fetch(new URL(path, url), { headers: OWNER });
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
    await (await fetch(new URL(path, url), { headers: OWNER })).arrayBuffer();
  } finally {
    Database.prototype.query = query;
  }
  if (!ran.length) throw new Error(`${path}: no query seen, so the count would say nothing`);
  return ran;
}

/** The API as someone else on the same server uses it. */
async function newAccount(server: TestServer, name: string) {
  const token = crypto.randomUUID();
  await server.run(
    Effect.gen(function* () {
      const store = yield* Store;
      const { id } = yield* store.createUser(name, MEMBER_ROLE_ID);
      yield* store.createToken({
        owner_id: id,
        name,
        token_hash: hashOpaqueToken(token),
        scopes: ["notes:read:self", "notes:write:self"],
        author: null,
        caller: null,
        allowed_clients: [],
        expires_at: null,
        limit: null,
      });
    }),
  );
  return apiOn(server.url, "human", token);
}

/** Prints what one read of `path` costs, and with `plans` how the database runs each query. */
async function readAt(url: URL, path: string, when: string, plans = false) {
  const ran = await queriesOf(url, path);
  console.log(`${when}, ${path}: ${await timesOf(url, path)}, ${ran.length} queries`);
  if (!plans) return;
  for (const [sql, runs] of Map.groupBy(ran, (one) => one.sql)) {
    console.log(`\n  ${runs.length}x ${sql.replace(/\s+/g, " ").trim()}`);
    const plan = runs[0]!.db.query<{ detail: string }, []>(`EXPLAIN QUERY PLAN ${sql}`).all();
    for (const { detail } of plan) console.log(`     ${detail}`);
  }
}

await warnIfBusy();
if (grow) {
  for (const size of [Math.floor(many / 10), many]) {
    const server = await testServer({ token: TOKEN });
    try {
      await addNotes(apiOn(server.url, "human", TOKEN), size, shape);
      for (const path of paths) await readAt(server.url, path, `${size} notes`, size === many);
      if (size !== many || accounts === 1) continue;
      for (let other = 1; other < accounts; other++)
        await addNotes(await newAccount(server, `Other ${other}`), size, shape);
      console.log("");
      for (const path of paths)
        await readAt(server.url, path, `${size} notes, beside ${accounts - 1} more with as many`);
    } finally {
      await server.stop();
    }
  }
  process.exit();
}
if (!paths.length)
  paths.push("/api/notes", "/api/notes?q=%23task", "/api/tags", "/api/properties", "/api/views");

const server = await testServer({ token: TOKEN });
const dir = mkdtempSync(join(tmpdir(), "pad-measure-"));
try {
  await seedBusy(apiOn(server.url, "human", TOKEN));
  for (const path of paths) console.log(`${path}: ${await timesOf(server.url, path)}`);
  const build = await Bun.build({ ...web(dir), metafile: true });
  let total = 0;
  let first = 0;
  let heaviest: string[] = [];
  for (const [file, out] of Object.entries(build.metafile?.outputs ?? {})) {
    if (!file.endsWith(".js")) continue;
    const size = gzipSync(await Bun.file(join(dir, file)).bytes()).byteLength;
    total += size;
    if (Object.keys(out.inputs).some((input) => input.endsWith("src/app/ui/main.tsx"))) {
      first = size;
      heaviest = Object.entries(out.inputs)
        .toSorted(([, a], [, b]) => b.bytesInOutput - a.bytesInOutput)
        .slice(0, 8)
        .map(([input, { bytesInOutput }]) => `  ${kb(bytesInOutput)} ${input}`);
    }
  }
  console.log(`PWA JavaScript, gzipped: ${kb(first)} at first, ${kb(total)} in all`);
  console.log(`The heaviest files in what loads at first, not gzipped:\n${heaviest.join("\n")}`);
  console.log("Alone, these say nothing: run it in a worktree of `main` too, and report both.");
} finally {
  rmSync(dir, { recursive: true, force: true });
  await server.stop();
}
