// Hardened HTTP response headers shared by both the Effect API router and Bun's static/HTML pages.
// Measured against Helmet, Hono secureHeaders, OWASP HTTP Headers Cheat Sheet, and MDN Observatory.
// Each header can be toggled in `SECURITY_POLICY` below so a single header can be rolled back alone.
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

const isLoopbackHost = (host: string | undefined) => !host || LOOPBACK_HOST.test(host);

/** Browser features denied on every response, kept in one list. */
export const DENIED_FEATURES = [
  "camera=()",
  "microphone=()",
  "geolocation=()",
  "payment=()",
  "usb=()",
] as const;

/**
 * How the paths served cross-origin on purpose start: OAuth discovery metadata read by browser-side
 * clients, and the app's icons, which another site shows beside its address (a dashboard, a list of
 * links). Exempted from `Cross-Origin-Resource-Policy: same-origin`, so nothing of a person's may
 * be at one.
 */
export const CROSS_ORIGIN_RESOURCE_PATHS = [
  "/.well-known/",
  "/favicon.ico",
  "/icon.svg",
  "/icon-",
  "/apple-touch-icon",
] as const;

const isCrossOriginResource = (path: string | undefined) =>
  path !== undefined && CROSS_ORIGIN_RESOURCE_PATHS.some((prefix) => path.startsWith(prefix));

/** Switchable baseline policy table; set an entry to `null` to disable it without reverting all. */
export const SECURITY_POLICY: Readonly<Record<string, string | null>> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": DENIED_FEATURES.join(", "),
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "origin-agent-cluster": "?1",
  "x-frame-options": "DENY",
  "x-permitted-cross-domain-policies": "none",
  "x-dns-prefetch-control": "off",
  "x-xss-protection": "0",
};

/** Default CSP for non-HTML/API responses; HTML pages set their own stricter policy in pages.ts. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

/** Headers stripped from every outgoing response so runtime versions are not leaked. */
const STRIPPED_HEADERS = ["server", "x-powered-by"] as const;

/**
 * Baseline security headers sent on every response. HSTS is emitted only for non-loopback HTTPS
 * origins and intentionally omits `includeSubDomains` and `preload` so sibling subdomains on a
 * self-hoster's domain are never affected.
 */
export function securityHeaders({
  publicUrl,
  host,
  forwardedProto,
  requestProtocol,
  path,
  api = false,
}: {
  publicUrl?: string | undefined;
  host?: string | undefined;
  forwardedProto?: string | undefined;
  requestProtocol?: string | undefined;
  path?: string | undefined;
  api?: boolean | undefined;
}): Record<string, string> {
  const effectiveHost = publicUrl ? new URL(publicUrl).host : host;
  const isHttps =
    publicUrl?.startsWith("https:") === true ||
    forwardedProto?.split(",")[0]?.trim().toLowerCase() === "https" ||
    requestProtocol === "https:";
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(SECURITY_POLICY)) {
    if (value === null) continue;
    if (name === "cross-origin-resource-policy" && isCrossOriginResource(path)) {
      headers[name] = "cross-origin";
      continue;
    }
    headers[name] = value;
  }
  if (api) headers["content-security-policy"] = API_CSP;
  if (isHttps && !isLoopbackHost(effectiveHost)) {
    headers["strict-transport-security"] = "max-age=31536000";
  }
  return headers;
}

/** Public `/api/*` endpoints intentionally cacheable or non-user-specific. */
const PUBLIC_CACHE_API_PATHS = new Set(["/api/health", "/api/components"]);

const pathOf = (url: string) => {
  try {
    return new URL(url, "http://localhost").pathname;
  } catch {
    return undefined;
  }
};

/** Global Effect router middleware attaching baseline security headers and safe cache defaults. */
export const securityHeadersMiddleware = (publicUrl?: string) =>
  HttpRouter.middleware(
    (handler) =>
      Effect.gen(function* () {
        const req = yield* HttpServerRequest.HttpServerRequest;
        let response = yield* handler;
        const path = pathOf(req.originalUrl);
        const contentType = response.headers["content-type"] ?? "";
        const isHtml = contentType.includes("text/html");
        const isJson = contentType.includes("json");
        const isApiPath =
          path !== undefined && (path.startsWith("/api/") || path.startsWith("/oauth/"));
        const hasCsp = "content-security-policy" in response.headers;
        const extra = securityHeaders({
          publicUrl,
          host: req.headers["host"],
          forwardedProto: req.headers["x-forwarded-proto"],
          requestProtocol: URL.canParse(req.originalUrl)
            ? new URL(req.originalUrl).protocol
            : undefined,
          path,
          // Never send `default-src 'none'` on service worker scripts (`/sw.js`): browsers
          // enforce CSP on the worker's own `fetch()` calls.
          api: !isHtml && !hasCsp && path !== "/sw.js" && (isJson || isApiPath),
        });
        response = HttpServerResponse.setHeaders(response, extra);
        // Second line of defense behind edge cache rules: never let an authenticated API response
        // go out without `private` or `no-store`.
        if (
          path?.startsWith("/api/") &&
          !PUBLIC_CACHE_API_PATHS.has(path) &&
          !("cache-control" in response.headers)
        ) {
          response = HttpServerResponse.setHeader(response, "cache-control", "private, no-store");
        }
        for (const name of STRIPPED_HEADERS) {
          response = HttpServerResponse.removeHeader(response, name);
        }
        return response;
      }),
    { global: true },
  );
