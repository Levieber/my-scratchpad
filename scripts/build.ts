#!/usr/bin/env bun
// The builds that bundle the PWA, through Bun.build rather than `bun build`: the CLI doesn't run
// bunfig's [serve.static] plugins, and without the Tailwind plugin (tailwind.ts) the PWA's CSS doesn't compile.
// What each one bundles is in builds.ts.
//
//   bun scripts/build.ts pad [--outfile=path]      `pad`, one trimmed AOT executable (dist/pad); --no-aot is ten times
//                                                  faster to build, for a test that needs only a program without Bun
//   bun scripts/build.ts server [--outfile=path]   the server alone, the same way (dist/pad-server)
//   bun scripts/build.ts services [--outfile=path] the API with the remote MCP server on its origin, one process (dist/pad-services)
//   bun scripts/build.ts web                       the PWA alone (dist/web), which the server serves in production
import { parseArgs } from "node:util";

import { executable, web } from "./builds";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { outfile: { type: "string" }, "no-aot": { type: "boolean" } },
});

const BUILDS = {
  pad: (out = "dist/pad") => executable("src/cli.ts", out, values["no-aot"] ? { aot: false } : {}),
  server: (out = "dist/pad-server") =>
    executable("src/server.ts", out, { split: true, dotenv: true }),
  services: (out = "dist/pad-services") =>
    executable("src/services.ts", out, { split: true, dotenv: true }),
  web: (out = "dist/web") => web(out),
};

const target = positionals[0] ?? "pad";
const config = Object.hasOwn(BUILDS, target)
  ? BUILDS[target as keyof typeof BUILDS](values.outfile)
  : undefined;
if (!config) {
  console.error(`Unknown build "${target}": pad, server, services or web`);
  process.exit(2);
}

const result = await Bun.build(config);
for (const log of result.logs) console.error(log);
if (!result.success) process.exit(1);
