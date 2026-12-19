#!/usr/bin/env bun
// The MCP server over stdio, run from source: `pad mcp` is the same server in the program. It stays
// at this path because the setup of a checkout, and entries made by hand, record it.
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as Effect from "effect/Effect";

import { signInNamed } from "@/mcp/args";
import { serveStdio } from "@/mcp/stdio";

signInNamed(process.argv.slice(2)).pipe(
  Effect.orDie,
  Effect.flatMap(serveStdio),
  BunRuntime.runMain,
);
