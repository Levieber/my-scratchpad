// Password hashing (argon2id), opaque invite tokens, first-run setup tokens, and login rate limiting.
import { createHash, timingSafeEqual } from "node:crypto";

import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Redacted from "effect/Redacted";

const ARGON2 = { algorithm: "argon2id" } as const;

export const hashPassword = (password: string) => Bun.password.hash(password, ARGON2);

export const verifyPassword = (password: string, hash: string) =>
  Bun.password.verify(password, hash);

// Lazily hashed once per process so unknown usernames spend the same argon2id time as known ones.
let dummyHashPromise: Promise<string> | undefined;

export const dummyVerify = async (password: string) => {
  dummyHashPromise ??= hashPassword(crypto.randomUUID());
  await verifyPassword(password, await dummyHashPromise);
};

export const mintOpaqueToken = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

/** Plain SHA-256 is sufficient for 256-bit CSPRNG tokens. */
export const hashOpaqueToken = (token: string) =>
  createHash("sha256").update(token).digest("base64url");

export const matchesSecret = (given: string, secret: Redacted.Redacted) => {
  const [a, b] = [Buffer.from(given), Buffer.from(Redacted.value(secret))];
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Best-effort client key for rate limiting behind a single proxy. Reads `CF-Connecting-IP` only
 * when `trustCfProxy` is enabled (`PAD_TRUST_CF_PROXY=1`), so direct callers can't spoof it.
 */
export const clientKey = (req: HttpServerRequest.HttpServerRequest, trustCfProxy = false) => {
  if (trustCfProxy) {
    const cf = req.headers["cf-connecting-ip"]?.trim();
    if (cf) return cf;
  }
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return req.headers["x-real-ip"]?.trim() || "local";
};
