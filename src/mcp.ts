#!/usr/bin/env bun
// MCP (stdio) adapter over the HTTP API, so a coding agent gets native scratchpad tools. It stays
// at this path because `claude mcp add` records it; the tools are in mcp/.
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as BunStdio from "@effect/platform-bun/BunStdio";
import * as McpServer from "effect/ai/McpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";

import { Client } from "@/client/client";
import { ClientConfig } from "@/config/client";
import { optional } from "@/config/env";
import { signInNamed } from "@/mcp/args";
import { authorMiddleware, modelMiddleware } from "@/mcp/author";
import { Handlers } from "@/mcp/handlers";
import { Server } from "@/mcp/server";
import { Notes } from "@/mcp/tools";

// The client names itself in its handshake (clientInfo.name).
const Author = Layer.unwrap(
  Effect.gen(function* () {
    const fixed = yield* optional("PAD_AUTHOR");
    const { profile } = yield* ClientConfig;
    return authorMiddleware(
      Option.getOrUndefined(profile),
      Option.getOrUndefined(fixed),
      ({ requestContext }) => requestContext.clientInfo?.name,
    );
  }),
);

// `Layer.launch` sits on `Effect.never` even after stdin closes, so wait on stdin EOF instead
// and let the scope tear down cleanly when the client disconnects.
const stdinClosed = Effect.callback<void>((resume) => {
  if (process.stdin.readableEnded || process.stdin.destroyed) {
    resume(Effect.void);
    return Effect.void;
  }
  const done = () => resume(Effect.void);
  process.stdin.once("end", done);
  process.stdin.once("close", done);
  return Effect.sync(() => {
    process.stdin.off("end", done);
    process.stdin.off("close", done);
  });
});

// An agent's own sign-in when its entry says `--agent <name>` (or `--token-file <path>`): the
// secret is in a private file, not in the agent's config or this process's arguments.
const config = Layer.unwrap(
  Effect.map(Effect.orDie(signInNamed(process.argv.slice(2))), ClientConfig.layerAt),
);

const mcpLayer = McpServer.toolkit(Notes).pipe(
  Layer.provide([Handlers, Author, modelMiddleware]),
  // Its own author is the fallback: Author sets each call's.
  Layer.provide([Client.layer("mcp", { author: "agent" }, config), Server]),
  Layer.provide([config, BunStdio.layer]),
  // stdout is the protocol; anything logged goes to stderr.
  Layer.provide(Layer.succeed(Logger.LogToStderr, true)),
);

Effect.scoped(Layer.build(mcpLayer).pipe(Effect.andThen(stdinClosed))).pipe(BunRuntime.runMain);
