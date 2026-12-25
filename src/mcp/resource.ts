// What the remote MCP server is to OAuth: a resource, not an authorization server. It tells a
// client where to sign in (the API server, RFC 9728), and lets a request through only with an
// access token that server issued, which it asks the API about instead of keeping a store of its
// own. The tools then call the API with that same token, so the API judges every call as the
// connector: the scopes the person approved, and the name its writes carry.
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { MCP_PATH } from "@/modules/access/domain/oauth";
import type { Scope } from "@/modules/access/domain/scopes";
import { ERROR_MESSAGES } from "@/shared/domain/errors";
import { REQUEST_ID_HEADER } from "@/shared/domain/operations";

/**
 * What the tools need between them, asked for by the challenge so a client requests no more:
 * notes, their trash, views, what files there are, share links and the activity feed. Not import, export,
 * backups or reverting.
 */
export const MCP_SCOPES: readonly Scope[] = [
  "notes:read:self",
  "notes:write:self",
  "notes:delete:self",
  "trash:read:self",
  "trash:restore:self",
  "views:read:self",
  "views:write:self",
  "shares:read:self",
  "shares:write:self",
  "activity:read:self",
  "files:read:self",
];

/** The token a request carries, as `Authorization: Bearer` gives it. */
export const bearerOf = (authorization: string | undefined) =>
  /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1];

export const makeResource = ({
  publicUrl,
  authorizationServer,
  apiUrl,
}: {
  /** This server's origin: the resource is `/mcp` on it. */
  publicUrl: string;
  /** Where people reach the API: the authorization server a client signs in at. */
  authorizationServer: string;
  /** The API the tools call, which knows which tokens are live. */
  apiUrl: string;
}) => {
  const resource = `${publicUrl}${MCP_PATH}`;
  const resourceMetadataUrl = `${publicUrl}/.well-known/oauth-protected-resource${MCP_PATH}`;
  const scope = MCP_SCOPES.join(" ");

  const protectedResource = HttpServerResponse.jsonUnsafe({
    resource,
    authorization_servers: [authorizationServer],
    scopes_supported: MCP_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "Scratchpad",
  });

  const all: ReadonlyArray<HttpRouter.Route> = [
    HttpRouter.route("GET", "/.well-known/oauth-protected-resource", protectedResource),
    HttpRouter.route("GET", `/.well-known/oauth-protected-resource${MCP_PATH}`, protectedResource),
  ];
  const routes = HttpRouter.addAll(all);

  const challengeFor = (invalid: boolean) =>
    [
      `Bearer resource_metadata="${resourceMetadataUrl}"`,
      `scope="${scope}"`,
      ...(invalid
        ? ['error="invalid_token"', 'error_description="The access token is invalid or expired"']
        : []),
    ].join(", ");

  const unauthorized = (invalid: boolean) =>
    HttpServerResponse.jsonUnsafe(
      { error: "unauthorized", message: ERROR_MESSAGES.unauthorized },
      { status: 401, headers: { "www-authenticate": challengeFor(invalid) } },
    );

  /** Whether the API knows the token; undefined when it can't say (unreachable, failing). */
  const live = (token: string, requestId = "") =>
    Effect.tryPromise(async () => {
      const res = await fetch(`${apiUrl}/api/oauth/grant`, {
        headers: {
          authorization: `Bearer ${token}`,
          "x-pad-client": "mcp",
          [REQUEST_ID_HEADER]: requestId,
        },
        signal: AbortSignal.timeout(10_000),
      });
      // Nothing here reads the body, and an unread one holds the connection.
      await res.body?.cancel();
      return res.status;
    }).pipe(
      Effect.orElseSucceed(() => undefined),
      Effect.flatMap((status) =>
        status === 404
          ? Effect.as(
              Effect.logError(
                `${apiUrl} has no OAuth sign-in: the API needs account auth enabled for hosted MCP clients`,
              ),
              undefined,
            )
          : Effect.succeed(
              status === undefined
                ? undefined
                : status === 200
                  ? true
                  : status === 401
                    ? false
                    : undefined,
            ),
      ),
    );

  /**
   * Wraps the MCP endpoint: a request without a live access token is answered 401 with the
   * challenge that starts a client's discovery (RFC 9728 §5.1). When the API can't be asked the
   * answer is 503, not 401: the connector's sign-in may be fine, and a 401 would send it through
   * authorization again.
   */
  const requireToken = HttpRouter.middleware((handler) =>
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest;
      const token = bearerOf(req.headers["authorization"]);
      if (!token) return unauthorized(false);
      const known = yield* live(token, req.headers[REQUEST_ID_HEADER]);
      if (known === undefined)
        return HttpServerResponse.jsonUnsafe(
          { error: "unavailable", message: ERROR_MESSAGES.unavailable },
          { status: 503 },
        );
      if (!known) return unauthorized(true);
      return yield* handler;
    }),
  ).layer;

  return { routes, requireToken };
};
