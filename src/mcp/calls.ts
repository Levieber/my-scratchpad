// What the server's log can say of a tool call: its name goes with each request it makes to the API
// and, on the remote server, how it went is a line of its own. Never its arguments or its answer,
// which hold what the person wrote.
import * as McpServer from "effect/ai/McpServer";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import { ApiError, Operation, RequestId } from "@/client/client";
import { REQUEST_ID_HEADER } from "@/shared/operations";

/** Where a tool's handler leaves why it failed: the middleware around it can't read its answer. */
const Outcome = Context.Reference<{ code?: string } | undefined>("pad/Mcp/Outcome", {
  defaultValue: () => undefined,
});

/** The code of a failure without one of the API's: it never answered, or the tool refused. */
const codeOf = (cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause);
  if (!(error instanceof ApiError)) return "internal";
  return error.code ?? (error.status === 0 ? "unreachable" : "refused");
};

/**
 * `handlers`, each noting why it failed and telling the agent the request's id: all it shows of a
 * failure is its message.
 */
export const reporting = <H extends object>(handlers: H): H =>
  Object.fromEntries(
    Object.entries(handlers).map(([name, handle]) => [
      name,
      (...args: unknown[]) =>
        (handle(...args) as Effect.Effect<unknown, ApiError>).pipe(
          Effect.tapCause((cause) =>
            Effect.map(Outcome, (outcome) => {
              if (outcome) outcome.code = codeOf(cause);
            }),
          ),
          Effect.mapError(
            (e) =>
              new ApiError({
                status: e.status,
                message: e.told,
                code: e.code,
              }),
          ),
        ),
    ]),
  ) as H;

/** Names the tool on every request its call makes. */
export const operationMiddleware = McpServer.middleware((effect, { method, target }) =>
  method === "tools/call" ? Effect.provideService(effect, Operation, target) : effect,
).layer;

/**
 * One log line per tool call, under the id of the request that made it, which the call's own
 * requests to the API share. Only for the remote server: a local one reports nothing.
 */
export const callLogging = McpServer.middleware((effect, { method, target, headers }) => {
  if (method !== "tools/call") return effect;
  const requestId = headers[REQUEST_ID_HEADER];
  const outcome: { code?: string } = {};
  const started = performance.now();
  return effect.pipe(
    Effect.onExit((exit) => {
      // Arguments that don't fit the tool are refused before its handler runs.
      const code = outcome.code ?? (Exit.isFailure(exit) ? "invalidArguments" : undefined);
      return Effect.annotateLogs(Effect.logInfo("tool"), {
        requestId,
        tool: target,
        ok: code === undefined,
        ...(code !== undefined && { code }),
        durationMs: Math.round(performance.now() - started),
      });
    }),
    Effect.provideService(Outcome, outcome),
    Effect.provideService(RequestId, requestId),
  );
}).layer;
