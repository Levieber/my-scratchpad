// The MCP server over Streamable HTTP, for hosted MCP clients (Claude's connectors, ChatGPT…),
// which can't start a process the way a coding agent does. It is a client like the stdio server, and
// holds no credential of its own: whoever connects signs in with OAuth at the API server, and its
// tools call the API with the access token that gave them (resource.ts).
import * as BunHttpServer from "@effect/platform-bun/BunHttpServer";
import * as McpServer from "effect/ai/McpServer";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import type * as Runtime from "effect/Runtime";

import { CallerToken, Client } from "@/client/client";
import { ClientConfig } from "@/config/client";
import { DEFAULT_OAUTH_REDIRECTS, McpHttpConfig } from "@/config/mcp-http";
import { ERROR_MESSAGES } from "@/shared/errors";

import { Handlers } from "./handlers";
import { bearerOf, MCP_PATH, makeResource } from "./resource";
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

const pathOf = (url: string) => {
  try {
    return new URL(url, "http://localhost").pathname;
  } catch {
    return "?";
  }
};

// One line per request, as the API logs them: the path only, since the query of /authorize holds
// the client's state, and never the Authorization header.
const requestLogging = HttpRouter.middleware(
  (handler) =>
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest;
      const started = performance.now();
      const response = yield* handler;
      const path = pathOf(req.originalUrl);
      if (path !== "/health" || response.status >= 400)
        yield* Effect.annotateLogs(
          response.status >= 500 ? Effect.logError("request") : Effect.logInfo("request"),
          {
            method: req.method,
            path,
            status: response.status,
            durationMs: Math.round(performance.now() - started),
          },
        );
      return response;
    }),
  { global: true },
);

export type McpHttpOptions = {
  /** The API the tools call. */
  api: { url: string };
  /** The origin clients reach this server at. */
  publicUrl: string;
  /** Where people reach the API, which is where a client signs in; the API's own address when unset. */
  authorizationServer?: string | undefined;
  /** PAD_OAUTH_REDIRECTS: claude.ai's callbacks when unset. */
  oauthRedirects?: readonly string[] | undefined;
  hostname?: string | undefined;
  /** 0 picks a free one. */
  port?: number | undefined;
};

/** The MCP endpoint, its authorization server and a health check, on Bun. */
export const mcpHttpLayer = ({
  api,
  publicUrl,
  authorizationServer = api.url,
  oauthRedirects = DEFAULT_OAUTH_REDIRECTS,
  hostname = "127.0.0.1",
  port = 0,
}: McpHttpOptions) => {
  const resource = makeResource({ publicUrl, authorizationServer, apiUrl: api.url });
  // Each tool call is made with the token its request carried: the API, not this server, decides
  // what that connector may do and who its writes are by.
  const callerToken = McpServer.middleware((effect, { headers }) => {
    const token = bearerOf(headers["authorization"]);
    return token === undefined
      ? effect
      : Effect.provideService(effect, CallerToken, Option.some(Redacted.make(token)));
  }).layer;
  const mcp = McpServer.toolkit(Notes).pipe(
    Layer.provide([Handlers, callerToken]),
    // No token of its own: every call names the connector's.
    Layer.provide(Client.layerWith({ url: api.url, author: "agent" })),
    Layer.provide(
      McpServer.layerHttp({
        ...serverOptions({ url: authorizationServer }),
        path: MCP_PATH,
        allowedOrigins: allowedOrigins(oauthRedirects),
      }).pipe(Layer.provide(resource.requireToken)),
    ),
  );
  const pages: ReadonlyArray<HttpRouter.Route> = [
    // Open, so the platform can tell the process is up; it says nothing about the API.
    HttpRouter.route("GET", "/health", HttpServerResponse.jsonUnsafe({ ok: true })),
    HttpRouter.route(
      "GET",
      "/",
      HttpServerResponse.text(
        `Scratchpad's MCP server. Give ${publicUrl}${MCP_PATH} to your MCP client as a remote server; it signs in with OAuth at ${authorizationServer}.\n`,
      ),
    ),
    HttpRouter.route(
      "*",
      "*",
      HttpServerResponse.jsonUnsafe(
        { error: "notFound", message: ERROR_MESSAGES.notFound },
        { status: 404 },
      ),
    ),
  ];
  const app = Layer.mergeAll(mcp, resource.routes, HttpRouter.addAll(pages), requestLogging);
  return HttpRouter.serve(app, {
    disableLogger: true,
    disableListenLog: true,
  }).pipe(Layer.provideMerge(BunHttpServer.layer({ hostname, port })));
};

/** `bun src/mcp-http.ts`: the server on the configured address, in front of the configured API. */
export const main = Effect.gen(function* () {
  const config = yield* McpHttpConfig;
  const client = yield* ClientConfig;
  if (!config.publicUrl.startsWith("https://") && config.production)
    yield* Effect.logWarning(
      `${config.publicUrl} is not https: hosted MCP clients only connect to https servers. Set PAD_MCP_URL.`,
    );
  const authorizationServer = Option.getOrElse(config.authorizationServer, () => client.url);
  const live = mcpHttpLayer({
    api: { url: client.url },
    publicUrl: config.publicUrl,
    authorizationServer,
    oauthRedirects: config.oauthRedirects,
    hostname: config.host,
    port: config.port,
  });
  return yield* Layer.launch(
    Layer.effectDiscard(
      HttpServer.addressFormattedWith((address) =>
        Effect.log(
          `scratchpad MCP listening on ${address}: connect ${config.publicUrl}${MCP_PATH} (sign-in at ${authorizationServer}, API: ${client.url})`,
        ),
      ),
    ).pipe(
      Layer.provideMerge(live),
      // JSON lines in production, as the API writes them, so the platform can index them.
      Layer.provide(config.production ? Logger.layer([Logger.consoleJson]) : Layer.empty),
    ),
  );
});

/**
 * A signal (SIGTERM from a redeploy) is the requested shutdown and exits 0, as the API's
 * `teardown` (server/serve.ts) does: a non-zero code is what an on-failure restart policy reports
 * as a crash. Clients don't import the server, hence this copy.
 */
export const teardown: Runtime.Teardown = (exit, onExit) => {
  if (Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)) {
    console.log("Program finished successfully.");
    onExit(0);
  } else {
    console.error("Program ended with an error.");
    onExit(1);
  }
};
