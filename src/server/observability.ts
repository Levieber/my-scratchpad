// What the server tells whoever runs it: a request id on every request and response, one log line
// per request carrying it, and JSON logs in production so the platform can index them.
import * as Effect from "effect/Effect";
import type * as Exit from "effect/Exit";
import * as Headers from "effect/http/Headers";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Tracer from "effect/Tracer";

import { readError } from "@/shared/domain/errors";
import {
  loggedClient,
  loggedOperation,
  OPERATION_HEADER,
  REQUEST_ID_HEADER,
} from "@/shared/domain/operations";

// The platform's id first, so a line in its access log leads to ours (and to any error logged while
// handling the request); `x-request-id` lets a caller pick one; a request with neither gets its own.
const INCOMING_ID_HEADERS = ["x-railway-request-id", REQUEST_ID_HEADER, "cf-ray"];

// An id comes from outside and is echoed in a header and written to the log: accept only a short
// run of plain characters, and make up our own for anything else rather than cut it down.
const clean = (id: string | undefined) => (id && /^[\w.:/=+-]{1,128}$/.test(id) ? id : undefined);

export const requestIdOf = (headers: Record<string, string | undefined>) =>
  INCOMING_ID_HEADERS.map((name) => clean(headers[name])).find(Boolean) ?? crypto.randomUUID();

/** What handling one request tells its log line. */
type Observed = { route: string; dbMs: number };

/**
 * A span that adds up what the log line says and is then dropped: Effect names the matched route on
 * the request's span, which nothing outside the router can see, and times each SQL statement in one.
 */
class ObservingSpan extends Tracer.NativeSpan {
  constructor(
    options: ConstructorParameters<typeof Tracer.NativeSpan>[0],
    private readonly observed: Observed,
  ) {
    super(options);
  }

  override attribute(key: string, value: unknown) {
    if (key === "http.route") this.observed.route = String(value);
    super.attribute(key, value);
  }

  override end(endTime: bigint, exit: Exit.Exit<unknown, unknown>) {
    // A transaction's own span covers its statements, which count by themselves.
    if (this.kind === "client" && this.attributes.has("db.system.name"))
      this.observed.dbMs += Number(endTime - this.startTime) / 1e6;
    super.end(endTime, exit);
  }
}

/**
 * The code and the rule of a refusal, read from its body: every way of refusing (the API's, OAuth's,
 * the fallbacks') says them there. Neither is ever text from the request, unlike a rule's params.
 */
const refusalOf = ({ status, body }: HttpServerResponse.HttpServerResponse) => {
  if (status < 400 || body._tag !== "Uint8Array") return {};
  try {
    const { code, rule } = readError(JSON.parse(new TextDecoder().decode(body.body)));
    return { ...(code !== undefined && { code }), ...(rule !== undefined && { rule }) };
  } catch {
    return {};
  }
};

/**
 * Wraps every route (the fallbacks too). Logs written while handling the request carry its id; one
 * line per request says what was asked, by which client, and how it went. It names the route's
 * pattern, never the address: that holds note ids and share tokens, and its query string holds what
 * the user searched for. The Authorization header never leaves the request.
 */
export const requestLogging = HttpRouter.middleware(
  (handler) =>
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest;
      const requestId = requestIdOf(req.headers);
      const started = performance.now();
      const observed: Observed = { route: "*", dbMs: 0 };
      const response = yield* handler.pipe(
        // Whoever handles it may ask the API for more, under the same id (the MCP tools do).
        Effect.provideService(
          HttpServerRequest.HttpServerRequest,
          req.modify({ headers: Headers.set(req.headers, REQUEST_ID_HEADER, requestId) }),
        ),
        Effect.annotateLogs({ requestId }),
        Effect.withSpan("request", { kind: "server" }),
        Effect.withTracer(Tracer.make({ span: (options) => new ObservingSpan(options, observed) })),
      );
      const { status } = response;
      const { route } = observed;
      const operation = loggedOperation(req.headers[OPERATION_HEADER]);
      // A health check runs every few seconds on some platforms: it would drown the rest.
      if (route !== "/api/health" || status >= 400)
        yield* Effect.annotateLogs(
          status >= 500 ? Effect.logError("request") : Effect.logInfo("request"),
          {
            requestId,
            method: req.method,
            route,
            status,
            ...refusalOf(response),
            client: loggedClient(req.headers["x-pad-client"]),
            ...(operation !== undefined && { operation }),
            durationMs: Math.round(performance.now() - started),
            dbMs: Math.round(observed.dbMs * 10) / 10,
          },
        );
      return HttpServerResponse.setHeader(response, REQUEST_ID_HEADER, requestId);
    }),
  { global: true },
);

/** JSON lines on stdout in production; the readable default everywhere else. */
export const logsLayer = (production: boolean): Layer.Layer<never> =>
  production ? Logger.layer([Logger.consoleJson]) : Layer.empty;
