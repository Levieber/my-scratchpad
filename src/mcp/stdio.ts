// The MCP server over stdio, as a coding agent starts it (`pad mcp`, or src/mcp.ts from a
// checkout): the tools as an adapter over the HTTP API, for one client, until it goes.
import * as BunStdio from "@effect/platform-bun/BunStdio";
import * as McpServer from "effect/ai/McpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";

import { Client } from "@/client/client";
import { ClientConfig, type SignIn } from "@/config/client";
import { optional } from "@/config/env";
import { authorMiddleware, modelMiddleware } from "@/mcp/author";
import { operationMiddleware } from "@/mcp/calls";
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

/** Serves until the client goes, with the sign-in `chosen`, else the environment's. */
export const serveStdio = (chosen?: SignIn) => {
  const config = ClientConfig.layerAt(chosen);
  const server = McpServer.toolkit(Notes).pipe(
    Layer.provide([Handlers, Author, modelMiddleware, operationMiddleware]),
    // Its own author is the fallback: Author sets each call's.
    Layer.provide([Client.layer("mcp", { author: "agent" }, config), Server]),
    Layer.provide([config, BunStdio.layer]),
    // stdout is the protocol; anything logged goes to stderr.
    Layer.provide(Layer.succeed(Logger.LogToStderr, true)),
  );
  return Effect.scoped(Layer.build(server).pipe(Effect.andThen(stdinClosed)));
};
