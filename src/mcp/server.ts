// The MCP server itself: the protocol versions it speaks and the instructions Claude shows for it,
// the same over stdio (coding agents) and over HTTP (hosted clients).
import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpServer from "effect/ai/McpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ClientConfig } from "@/config/client";
import { REFERENCE_MEANING, REFERENCE_TAG } from "@/shared/reference";

/** Who the server says it is, and what it tells the agent, for the app at `url`. */
export const serverOptions = ({ url }: { url: string }) => ({
  name: "scratchpad",
  version: "0.1.0",
  // Newest first; a client asking for an older revision gets that one.
  protocols: [
    McpProtocol.v2026_07_28,
    McpProtocol.v2025_11_25,
    McpProtocol.v2025_06_18,
    McpProtocol.v2025_03_26,
    McpProtocol.v2024_11_05,
  ] as const,
  instructions: `The user's personal scratchpad, shared between them (via a PWA and the \`pad\` CLI) and you.
Use it to: look up context the user jotted down (search before asking them to repeat themselves), save notes/findings/TODOs they ask you to remember, and keep a running log on long tasks.
Your writes are recorded under your client's own name (for a connector, the name it registered with; lowercased, e.g. "codex-cli"), or under PAD_AUTHOR when the server sets it; \`author:agent\` finds every agent's notes. Web UI: ${url}
A note tagged \`${REFERENCE_TAG}\` is a reference: ${REFERENCE_MEANING} Anything else is used once or finished: to-dos, learnings, logs, reviews. A use case is a tag too: a launch checklist is tagged ${REFERENCE_TAG}, checklist, launch.`,
});

/** Over stdio, for the app the client config points at. */
export const Server = Layer.unwrap(
  Effect.gen(function* () {
    const { url } = yield* ClientConfig;
    return McpServer.layerStdio(serverOptions({ url }));
  }),
);
