// The API and the MCP server over HTTP in one process: `bun src/services.ts` (Railway runs it
// compiled, /app/pad-services). A host that measures each container's memory counts Bun's runtime
// once per container, ~85 MB of it the executable's own pages, so two services pay it twice;
// one process pays it, and the runtime's heap, once (docs/deployment.md). The MCP server keeps a port
// of its own, on loopback only, and the API hands `/mcp` to it: one origin for people and for
// connectors. It still calls the API over HTTP, on loopback.
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { ClientConfig } from "@/config/client";
import { port, publicOrigin } from "@/config/env";
import { DEFAULT_MCP_PORT } from "@/config/mcp-http";
import { main as mcp } from "@/mcp/http";
import { main as server, teardown } from "@/server/serve";

const both = Effect.gen(function* () {
  const apiPort = yield* port;
  // The platform's PORT and public domain are the API's, and so is the connectors' origin: the
  // MCP server's resource is `<that origin>/mcp` and they sign in there. Its own port (PAD_MCP_PORT,
  // else 7778) is bound to loopback, for the API to hand `/mcp` to. PAD_URL is pinned to the API
  // beside it, so a stray one never sends its calls the long way.
  const apiPublic = yield* publicOrigin("PAD_PUBLIC_URL");
  const origin = Option.getOrElse(apiPublic, () => `http://127.0.0.1:${apiPort}`);
  const mcpPort = yield* Config.Port("PAD_MCP_PORT").pipe(Config.withDefault(DEFAULT_MCP_PORT));
  const mcpEnv = ConfigProvider.fromEnvRecord({
    ...process.env,
    PORT: undefined,
    RAILWAY_PUBLIC_DOMAIN: undefined,
    PAD_HOST: "127.0.0.1",
    PAD_MCP_PORT: String(mcpPort),
    PAD_MCP_URL: origin,
    PAD_URL: `http://127.0.0.1:${apiPort}`,
    PAD_PUBLIC_URL: origin,
  });
  const apiEnv = ConfigProvider.fromEnvRecord({
    ...process.env,
    PAD_MCP_UPSTREAM: `http://127.0.0.1:${mcpPort}`,
  });
  // Either one failing ends the other and the process, so the platform restarts both.
  yield* Effect.all(
    [
      server.pipe(Effect.provide(ConfigProvider.layer(apiEnv))),
      mcp.pipe(Effect.provide(ClientConfig.layer), Effect.provide(ConfigProvider.layer(mcpEnv))),
    ],
    { concurrency: "unbounded", discard: true },
  );
});

BunRuntime.runMain(both, { teardown });
