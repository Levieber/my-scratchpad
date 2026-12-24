// The MCP server itself: the protocol versions it speaks and the instructions Claude shows for it,
// the same over stdio (coding agents) and over HTTP (hosted clients).
import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpServer from "effect/ai/McpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ClientConfig } from "@/config/client";
import { VERSION } from "@/shared/domain/version";

/** Who the server says it is, and what it tells the agent, for the app at `url`. */
export const serverOptions = ({ url }: { url: string }) => ({
  name: "scratchpad",
  version: VERSION,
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
Your writes are recorded under the author your sign-in was approved with, else your client's own name (lowercased, e.g. "codex-cli") or the PAD_AUTHOR a local server sets, and say they came through this server (\`client:mcp\`) and from which program (\`caller:<name>\`). When you change something, pass \`model\`, the id of the model you are, if you know it. \`author:agent\` finds every agent's notes. Web UI: ${url}`,
});

/** Over stdio, for the app the client config points at. */
export const Server = Layer.unwrap(
  Effect.gen(function* () {
    const { url } = yield* ClientConfig;
    return McpServer.layerStdio(serverOptions({ url }));
  }),
);
