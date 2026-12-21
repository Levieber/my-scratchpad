// Hardened HTTP response headers shared by both the Effect API router and Bun's static/HTML pages.
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Effect from "effect/Effect";

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

const isLoopbackHost = (host: string | undefined) => !host || LOOPBACK_HOST.test(host);

/**
 * Baseline security headers sent on every response. HSTS is emitted only for non-loopback HTTPS
 * origins and intentionally omits `includeSubDomains` so sibling subdomains stay unaffected.
 */
export function securityHeaders({
  publicUrl,
  host,
  forwardedProto,
  requestProtocol,
}: {
  publicUrl?: string | undefined;
  host?: string | undefined;
  forwardedProto?: string | undefined;
  requestProtocol?: string | undefined;
}): Record<string, string> {
  const effectiveHost = publicUrl ? new URL(publicUrl).host : host;
  const isHttps =
    publicUrl?.startsWith("https:") === true ||
    forwardedProto?.split(",")[0]?.trim().toLowerCase() === "https" ||
    requestProtocol === "https:";
  const headers: Record<string, string> = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
  };
  if (isHttps && !isLoopbackHost(effectiveHost)) {
    headers["strict-transport-security"] = "max-age=31536000";
  }
  return headers;
}

/** Global Effect router middleware attaching baseline security headers to every response. */
export const securityHeadersMiddleware = (publicUrl?: string) =>
  HttpRouter.middleware(
    (handler) =>
      Effect.gen(function* () {
        const req = yield* HttpServerRequest.HttpServerRequest;
        const response = yield* handler;
        const extra = securityHeaders({
          publicUrl,
          host: req.headers["host"],
          forwardedProto: req.headers["x-forwarded-proto"],
          requestProtocol: URL.canParse(req.originalUrl)
            ? new URL(req.originalUrl).protocol
            : undefined,
        });
        return HttpServerResponse.setHeaders(response, extra);
      }),
    { global: true },
  );
