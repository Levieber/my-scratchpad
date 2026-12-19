// The remote MCP server answers on the API's own origin: a connector is given one address, and
// the API that signs it in is the origin its resource names. Where the MCP server runs beside the
// API (src/services.ts) these paths are handed to it over loopback; it stays a separate server and
// a client of this one, and this only moves bytes. Nothing of the person's session goes along: the
// MCP server reads a bearer only.
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { ERROR_MESSAGES } from "@/shared/errors";

const PATHS = [
  "/mcp",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/mcp",
] as const;
const NOT_FORWARDED = new Set([
  "host",
  "connection",
  "content-length",
  "cookie",
  "transfer-encoding",
]);

export const mcpProxyRoutes = (upstream: string | undefined): ReadonlyArray<HttpRouter.Route> =>
  upstream === undefined
    ? []
    : PATHS.map((path) =>
        HttpRouter.route(
          "*",
          path,
          Effect.gen(function* () {
            const req = yield* HttpServerRequest.HttpServerRequest;
            const body =
              req.method === "GET" || req.method === "HEAD"
                ? undefined
                : yield* req.arrayBuffer.pipe(Effect.orElseSucceed(() => undefined));
            const headers = new Headers();
            for (const [name, value] of Object.entries(req.headers))
              if (!NOT_FORWARDED.has(name) && value !== undefined) headers.set(name, value);
            const forwarded = yield* Effect.tryPromise(() =>
              fetch(`${upstream}${new URL(req.originalUrl, "http://local").pathname}`, {
                method: req.method,
                headers,
                ...(body !== undefined && { body }),
                redirect: "manual",
              }),
            ).pipe(Effect.option);
            // A stream (the SSE of an MCP session) is passed on as it arrives.
            return forwarded._tag === "Some"
              ? HttpServerResponse.fromWeb(forwarded.value)
              : HttpServerResponse.jsonUnsafe(
                  { error: "unavailable", message: ERROR_MESSAGES.unavailable },
                  { status: 503 },
                );
          }),
        ),
      );
