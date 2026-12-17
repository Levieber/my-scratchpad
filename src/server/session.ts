// A browser's session: the cookie that carries it, the hash it is stored as, and which pages may
// write with it.
import { createHmac, timingSafeEqual } from "node:crypto";

import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Redacted from "effect/Redacted";

import { SESSION_DAYS } from "@/shared/sessions";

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
const options = (req: Request, publicUrl: string | undefined) => ({
  httpOnly: true,
  sameSite: "strict" as const,
  path: "/",
  secure:
    (req.headers["origin"] ?? publicUrl)?.startsWith("https:") === true ||
    !LOOPBACK.test(req.headers["host"] ?? ""),
});

export const withSessionCookie = (
  res: HttpServerResponse.HttpServerResponse,
  req: Request,
  value: string,
  publicUrl: string | undefined,
) =>
  HttpServerResponse.setCookieUnsafe(res, COOKIE, value, {
    ...options(req, publicUrl),
    maxAge: `${SESSION_DAYS} days`,
  });

export const withoutSessionCookie = (
  res: HttpServerResponse.HttpServerResponse,
  req: Request,
  publicUrl: string | undefined,
) =>
  HttpServerResponse.setCookieUnsafe(res, COOKIE, "", {
    ...options(req, publicUrl),
    maxAge: 0,
    expires: new Date(0),
  });
