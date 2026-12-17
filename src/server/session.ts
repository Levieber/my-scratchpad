// A browser's session: the cookie that carries it, the hash it is stored as, and which pages may
// write with it.
import { createHmac, timingSafeEqual } from "node:crypto";

import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Redacted from "effect/Redacted";

import { SESSION_DAYS, SIGNED_IN_COOKIE } from "@/shared/sessions";

type Request = HttpServerRequest.HttpServerRequest;

const COOKIE = "pad_session";

export const mintSession = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

/** Keyed by PAD_TOKEN, so changing it ends every session made with the old one. */
export const hashSession = (value: string, token: Redacted.Redacted) =>
  createHmac("sha256", Redacted.value(token)).update(value).digest("base64url");

export const isToken = (given: string, token: Redacted.Redacted) => {
  const [a, b] = [Buffer.from(given), Buffer.from(Redacted.value(token))];
  return a.length === b.length && timingSafeEqual(a, b);
};

export const isBearer = (authorization: string, token: Redacted.Redacted) =>
  authorization === `Bearer ${Redacted.value(token)}`;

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

/** The session's cookie and, beside it, the marker the page reads (shared/sessions.ts). */
const withCookies = (
  res: HttpServerResponse.HttpServerResponse,
  req: Request,
  publicUrl: string | undefined,
  [session, marker]: [string, string],
  expiry: typeof LASTS | typeof ENDED,
) => {
  const attributes = {
    ...options(req.headers["origin"], req.headers["host"], publicUrl),
    ...expiry,
  };
  return HttpServerResponse.setCookieUnsafe(
    HttpServerResponse.setCookieUnsafe(res, COOKIE, session, { ...attributes, httpOnly: true }),
    SIGNED_IN_COOKIE,
    marker,
    attributes,
  );
};

export const withSessionCookie = (
  res: HttpServerResponse.HttpServerResponse,
  req: Request,
  value: string,
  publicUrl: string | undefined,
) => withCookies(res, req, publicUrl, [value, "1"], LASTS);

export const withoutSessionCookie = (
  res: HttpServerResponse.HttpServerResponse,
  req: Request,
  publicUrl: string | undefined,
) => withCookies(res, req, publicUrl, ["", ""], ENDED);

/**
 * The marker for a page asked with a session and none, such as by a browser signed in before there
 * was one: its `Set-Cookie`, or undefined. The session isn't checked here; a dead one is refused
 * by the first request the app makes, which takes both cookies away.
 */
export const missingMarker = (headers: Headers, publicUrl: string | undefined) => {
  const cookies = new Bun.CookieMap(headers.get("cookie") ?? "");
  if (!cookies.get(COOKIE) || cookies.has(SIGNED_IN_COOKIE)) return undefined;
  return new Bun.Cookie(SIGNED_IN_COOKIE, "1", {
    ...options(headers.get("origin") ?? undefined, headers.get("host") ?? undefined, publicUrl),
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  }).serialize();
};
