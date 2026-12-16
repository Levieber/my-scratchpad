// How a path becomes a route: one handler per method, the bearer check, and the translation of
// every refusal and store failure into an error response.
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import type * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Redacted from "effect/Redacted";

import { errorJson, type Failure, refuse } from "./http";
import { redactPath } from "./observability";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

type Method = (typeof METHODS)[number];

/** A route's handler: it reads the request and its route params, nothing else per request. */
export type Handler = Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  Failure,
  HttpServerRequest.HttpServerRequest | HttpRouter.RouteContext
>;

/**
 * `resource` for a server: with `token`, every resource but those opened with `auth: false` needs
 * it as a bearer token.
 */
export const resourceWith = (token: Redacted.Redacted | undefined) => {
  const authorized = (req: HttpServerRequest.HttpServerRequest) =>
    !token || req.headers["authorization"] === `Bearer ${Redacted.value(token)}`;

  // Turns refusals and the store's typed failures into error responses. Defects are bugs:
  // logged in full, answered with `internal`.
  const guard = (handler: Handler, { auth = true } = {}) =>
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest;
      if (auth && !authorized(req)) return yield* refuse("unauthorized", 401);
      return yield* handler;
    }).pipe(
      Effect.catchTags({
        HttpError: (e) =>
          Effect.succeed(errorJson(e.code, e.status, e.message, e.headers, e.said, e.position)),
        NoteNotFound: () => Effect.succeed(errorJson("noteNotFound", 404)),
        NoteExists: () => Effect.succeed(errorJson("noteExists", 409)),
        NoteChanged: () => Effect.succeed(errorJson("noteChanged", 412)),
        EditRefused: (e) =>
          Effect.succeed(
            errorJson(
              e.code,
              409,
              `edits[${e.index}]: its old text ${e.count ? `is in the note ${e.count} times` : "isn't in the note"}`,
            ),
          ),
        ActivityNotFound: () => Effect.succeed(errorJson("activityNotFound", 404)),
        RevisionNotFound: () => Effect.succeed(errorJson("revisionNotFound", 404)),
        AmbiguousTemplate: (e) =>
          Effect.succeed(
            errorJson(
              "ambiguousTemplate",
              409,
              `More than one template is titled "${e.ref}": use the id of the one you mean (${e.ids.join(", ")})`,
            ),
          ),
        RecurringTargetMissing: (e) =>
          Effect.succeed(
            errorJson(
              "recurringTargetMissing",
              409,
              `into: "${e.into}" names no live page: fix or remove it, then try again`,
            ),
          ),
        RecurringNotFound: () => Effect.succeed(errorJson("recurringNotFound", 404)),
        TemplateNotFound: () => Effect.succeed(errorJson("templateNotFound", 404)),
        ViewNotFound: () => Effect.succeed(errorJson("viewNotFound", 404)),
        ViewExists: () => Effect.succeed(errorJson("viewExists", 409)),
        ViewInTrash: () => Effect.succeed(errorJson("viewNameInTrash", 409)),
        InvalidParent: (e) =>
          Effect.succeed(errorJson("invalidParent", 400, e.reason, undefined, e)),
        InvalidViewOptions: (e) =>
          Effect.succeed(errorJson("invalidViewOptions", 400, `options: ${e.reason}`)),
        PinLimit: () => Effect.succeed(errorJson("pinLimit", 409)),
        ShareNotFound: () => Effect.succeed(errorJson("shareNotFound", 404)),
        // The driver's error is the diagnosis (a locked, missing or corrupt file), so it is logged.
        DatabaseUnavailable: (e) =>
          Effect.as(
            Effect.logError("database unavailable", e.cause),
            errorJson("unavailable", 503),
          ),
      }),
      Effect.catchDefect((defect) =>
        Effect.as(Effect.logError("unhandled", defect), errorJson("internal", 500)),
      ),
    );

  // One route per path: each method's handler, and 405 + Allow for every other method.
  return (
    path: HttpRouter.PathInput,
    handlers: Partial<Record<Method, Handler>>,
    options?: {
      auth?: boolean;
      /** Path params that are secrets: the request log shows `REDACTED` in their place. */
      redactedParams?: ReadonlyArray<string>;
    },
  ) => {
    const allow = Object.keys(handlers).join(", ");
    const redacts = (options?.redactedParams?.length ?? 0) > 0;
    return HttpRouter.route(
      "*",
      path,
      (req) => {
        const handler = handlers[req.method as Method];
        const response = handler
          ? guard(handler, options)
          : Effect.succeed(errorJson("methodNotAllowed", 405, undefined, { allow }));
        return redacts ? Effect.andThen(redactPath, response) : response;
      },
      { redactedParams: options?.redactedParams },
    );
  };
};
