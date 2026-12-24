#!/usr/bin/env bun
// What a change costs, to compare with the same run on `main` (.agents/skills/performance/SKILL.md):
//
//   bun run measure [<API path>...]
//
// Times reads of the API on the busy workspace's made-up notes, on a server of its own in memory,
// then sizes the PWA's JavaScript as it ships. The figures depend on the machine: only two runs on
// the same one, close together, say anything.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { web } from "@scripts/builds";
import { seedBusy } from "@test/e2e/busy-seed";
import { apiOn, testServer } from "@test/support";

const WARM_UP = 20;
const RUNS = 100;
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const paths = process.argv.slice(2);
if (paths.some((path) => !path.startsWith("/api/"))) {
  console.error("Usage: bun run measure [</api/path>...]");
  process.exit(2);
}
if (!paths.length)
  paths.push("/api/notes", "/api/notes?q=%23task", "/api/tags", "/api/properties", "/api/views");

const server = await testServer();
const dir = mkdtempSync(join(tmpdir(), "pad-measure-"));
try {
  await seedBusy(apiOn(server.url));
  for (const path of paths) {
    const times: number[] = [];
    let bytes = 0;
    for (let run = -WARM_UP; run < RUNS; run++) {
      const started = performance.now();
      const res = await fetch(new URL(path, server.url));
      bytes = (await res.arrayBuffer()).byteLength;
      if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
      if (run >= 0) times.push(performance.now() - started);
    }
    times.sort((a, b) => a - b);
    const at = (share: number) => `${times[Math.floor(RUNS * share)]!.toFixed(2)} ms`;
    console.log(`${path}: median ${at(0.5)}, p95 ${at(0.95)}, ${bytes} B`);
  }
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
} finally {
  rmSync(dir, { recursive: true, force: true });
  await server.stop();
}
