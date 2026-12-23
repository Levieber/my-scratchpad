// The MCP server over Streamable HTTP, for hosted MCP clients (Claude's connectors, ChatGPT…),
// which can't start a process the way a coding agent does. Its routes are mounted on the API's own
// server by the composition root (src/services.ts), so a connector has one origin. It is a client
// of the API like the stdio server, over HTTP and holding no credential of its own: whoever
// connects signs in with OAuth at the API, and its tools call the API with the access token that
// gave them (resource.ts).
import * as McpServer from "effect/ai/McpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { CallerToken, Client } from "@/client/client";
import { DEFAULT_OAUTH_REDIRECTS } from "@/config/oauth";
import { MCP_PATH } from "@/shared/oauth";

import { modelMiddleware } from "./author";
import { callLogging, operationMiddleware } from "./calls";
import { Handlers } from "./handlers";
import { bearerOf, makeResource } from "./resource";
import { serverOptions } from "./server";
import { Notes } from "./tools";

// A browser sending an Origin is refused unless it is one of these (DNS rebinding). A hosted
// client calls from its servers, which may name its own origin: the one it receives codes at.
const allowedOrigins = (redirects: readonly string[]) => [
  ...new Set(
    redirects
      .map((uri) => new URL(uri))
      .filter((url) => url.protocol === "https:")
      .map((url) => url.origin),
  ),
];

export type McpHttpOptions = {
  /** The API the tools call: the server these routes are mounted on, at an address it answers on. */
  apiUrl: string;
  /** The origin clients reach the API, and so this resource, at; where they also sign in. */
  publicUrl: string;
  /** PAD_OAUTH_REDIRECTS: claude.ai's callbacks when unset. */
  oauthRedirects?: readonly string[] | undefined;
};

/** `/mcp` and its metadata, for the API's router. */
export const mcpRoutes = ({
  apiUrl,
  publicUrl,
  oauthRedirects = DEFAULT_OAUTH_REDIRECTS,
}: McpHttpOptions) => {
  const resource = makeResource({ publicUrl, authorizationServer: publicUrl, apiUrl });
  // Each tool call is made with the token its request carried: the API, not this server, decides
  // what that connector may do and who its writes are by.
  const callerToken = McpServer.middleware((effect, { headers }) => {
    const token = bearerOf(headers["authorization"]);
    return token === undefined
      ? effect
      : Effect.provideService(effect, CallerToken, Option.some(Redacted.make(token)));
  }).layer;
  const mcp = McpServer.toolkit(Notes).pipe(
    Layer.provide([Handlers, callerToken, modelMiddleware, operationMiddleware, callLogging]),
    // No token of its own: every call names the connector's.
    Layer.provide(Client.layerWith({ url: apiUrl, author: "agent", client: "mcp" })),
    Layer.provide(
      McpServer.layerHttp({
        ...serverOptions({ url: publicUrl }),
        path: MCP_PATH,
        allowedOrigins: allowedOrigins(oauthRedirects),
      }).pipe(Layer.provide(resource.requireToken)),
    ),
  );
  return Layer.mergeAll(mcp, resource.routes);
};
