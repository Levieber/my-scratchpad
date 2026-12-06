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
import { authorMiddleware } from "@/mcp/author";
import { Handlers } from "@/mcp/handlers";
import { Server } from "@/mcp/server";
import { Notes } from "@/mcp/tools";

// The client names itself in its handshake (clientInfo.name).
const Author = Layer.unwrap(
  Effect.gen(function* () {
    const fixed = yield* optional("PAD_AUTHOR");
    return authorMiddleware(
      Option.getOrUndefined(fixed),
      ({ requestContext }) => requestContext.clientInfo?.name,
    );
  }),
);

McpServer.toolkit(Notes).pipe(
  Layer.provide([Handlers, Author]),
  // Its own author is the fallback: Author sets each call's.
  Layer.provide([Client.layer("agent"), Server]),
  Layer.provide([ClientConfig.layer, BunStdio.layer]),
  // stdout is the protocol; anything logged goes to stderr.
  Layer.provide(Layer.succeed(Logger.LogToStderr, true)),
  Layer.launch,
  BunRuntime.runMain,
);
