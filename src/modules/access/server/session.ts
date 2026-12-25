// A browser's session: the cookie that carries it, the hash it is stored as, and which pages may
// write with it.
import { createHash } from "node:crypto";

import * as Effect from "effect/Effect";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { refuse } from "@/app/server/http";
import { SESSION_DAYS, SIGNED_IN_COOKIE } from "@/modules/access/domain/sessions";
import { ruled } from "@/shared/domain/rules";

type Request = HttpServerRequest.HttpServerRequest;

const COOKIE = "pad_session";

export const mintSession = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

export const sessionCookie = (req: Request): string | undefined => req.cookies[COOKIE];

/**
 * Whether the request's Origin is this server's own: the public URL, or the host the request came
 * to. The scheme is left out of the second, since a proxy that ends TLS passes the request on as
 * http. A browser names an Origin on every write, so none is refused too.
 */
export const ownOrigin = (req: Request, publicUrl: string | undefined) => {
  const origin = req.headers["origin"];
  if (!origin || !URL.canParse(origin)) return false;
  return origin === publicUrl || new URL(origin).host === req.headers["host"];
};

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const PUBLIC_AUTH_WRITES = new Set([
  "/api/session",
  "/api/auth/setup",
  "/api/password-resets/accept",
]);
const OAUTH_CLIENT_PATHS = new Set(["/oauth/register", "/oauth/token", "/oauth/revoke"]);

const pathOf = (url: string) => {
  try {
    return new URL(url, "http://localhost").pathname;
  } catch {
    return "";
  }
};

const isInviteAccept = (path: string) => /^\/api\/invites\/(?:[^/]+\/)?accept$/.test(path);

/**
 * Whether a state-changing request comes from this server's own pages: Fetch Metadata
 * (`Sec-Fetch-Site`) takes precedence (`same-origin` or `none` only; `same-site` is refused so
 * sibling subdomains cannot write). When `Sec-Fetch-Site` is absent, exact `Origin` matching
 * applies and a missing or `null` `Origin` is refused.
 */
export const isOwnRequest = (req: Request, publicUrl: string | undefined) => {
  const site = req.headers["sec-fetch-site"]?.trim().toLowerCase();
  if (site !== undefined) return site === "same-origin" || site === "none";
  return ownOrigin(req, publicUrl);
};

/**
 * Guards cookie-authenticated writes (and browser-originated public auth writes) against
 * cross-site request forgery. Bearer/Basic requests, safe methods, and OAuth client endpoints
 * skip the check. Called once from `resource.ts` so every refusal still flows through response
 * headers and logging middleware.
 */
export const checkCsrf = (req: Request, publicUrl: string | undefined) => {
  if (SAFE_METHODS.has(req.method) || req.headers["authorization"] !== undefined)
    return Effect.void;
  const path = pathOf(req.originalUrl);
  if (OAUTH_CLIENT_PATHS.has(path)) return Effect.void;
  const hasCookie = sessionCookie(req) !== undefined;
  const isAuthWrite = PUBLIC_AUTH_WRITES.has(path) || isInviteAccept(path);
  const hasBrowserMeta =
    req.headers["sec-fetch-site"] !== undefined || req.headers["origin"] !== undefined;
  if ((hasCookie || (isAuthWrite && hasBrowserMeta)) && !isOwnRequest(req, publicUrl)) {
    return Effect.fail(refuse("forbidden", 403, ruled("crossSite")));
  }
  return Effect.void;
};

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

// Secure everywhere but plain http on this machine, where a browser may refuse to keep it. A read
// names no Origin and a proxy may pass it on under a loopback Host, so then the public URL says
// which scheme people use: a refreshed cookie must not lose what sign-in gave it.
const options = (
  origin: string | undefined,
  host: string | undefined,
  publicUrl: string | undefined,
) => ({
  sameSite: "strict" as const,
  path: "/",
  secure: (origin ?? publicUrl)?.startsWith("https:") === true || !LOOPBACK.test(host ?? ""),
});

const LASTS = { maxAge: `${SESSION_DAYS} days` } as const;
const ENDED = { maxAge: 0, expires: new Date(0) } as const;

/** A session's cookie value, and the account it signs in. */
type Signed = { value: string; owner: string };

/**
 * The marker's value: another for each sign-in and the same while it lasts, so the page can tell a
 * sign-in happened since it sent a request. A one-way hash, which opens nothing, and the account.
 */
const markerOf = ({ value, owner }: Signed) =>
  `${createHash("sha256").update(value).digest("base64url").slice(0, 16)}.${owner}`;

/** Whether the browser's marker is one that doesn't name its account, so it is set again. */
export const markerOutdated = (req: Request, signed: Signed) => {
  const sent = req.cookies[SIGNED_IN_COOKIE];
  return sent !== undefined && sent !== markerOf(signed);
};

/** The session's cookie and, beside it, the marker the page reads (access/domain/sessions.ts). */
const withCookies = (
  res: HttpServerResponse.HttpServerResponse,
  req: Request,
  publicUrl: string | undefined,
  /** Null takes both away. */
  signed: Signed | null,
) => {
  const attributes = {
    ...options(req.headers["origin"], req.headers["host"], publicUrl),
    ...(signed ? LASTS : ENDED),
  };
  return HttpServerResponse.setCookieUnsafe(
    HttpServerResponse.setCookieUnsafe(res, COOKIE, signed?.value ?? "", {
      ...attributes,
      httpOnly: true,
    }),
    SIGNED_IN_COOKIE,
    signed ? markerOf(signed) : "",
    attributes,
  );
};

export const withSessionCookie = (
  res: HttpServerResponse.HttpServerResponse,
  req: Request,
  signed: Signed,
  publicUrl: string | undefined,
) => withCookies(res, req, publicUrl, signed);

export const withoutSessionCookie = (
  res: HttpServerResponse.HttpServerResponse,
  req: Request,
  publicUrl: string | undefined,
) => withCookies(res, req, publicUrl, null);
