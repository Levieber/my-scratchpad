// The MCP server inside `pad`, for an agent to start: the same one src/mcp.ts runs from source.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { pad, reported, usage } from "@/cli/root";
import { signInOf } from "@/mcp/args";

export const mcp = Command.make(
  "mcp",
  {
    tokenFile: Flag.String("token-file").pipe(
      Flag.withDescription("Use the sign-in in this file, for a client pad agent doesn't know"),
      Flag.optional,
    ),
  },
  Effect.fn(function* (a) {
    const { agent } = yield* pad;
    const signIn = yield* Effect.mapError(
      signInOf({ file: Option.getOrUndefined(a.tokenFile), agent: Option.getOrUndefined(agent) }),
      (e) => usage(e.message),
    );
    // Loaded only for this command: no other needs the tools, nor waits for them.
    const { serveStdio } = yield* Effect.promise(() => import("@/mcp/stdio"));
    yield* serveStdio(signIn);
  }, reported),
).pipe(Command.withDescription("Run the MCP server over stdio, as a coding agent starts it"));
