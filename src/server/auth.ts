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

/** Plain SHA-256 is sufficient for 256-bit CSPRNG tokens and does not depend on PAD_TOKEN. */
export const hashOpaqueToken = (token: string) =>
  createHash("sha256").update(token).digest("base64url");

export const matchesSecret = (given: string, secret: Redacted.Redacted) => {
  const [a, b] = [Buffer.from(given), Buffer.from(Redacted.value(secret))];
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Best-effort client key for in-memory rate limiting behind a single proxy. */
export const clientKey = (req: HttpServerRequest.HttpServerRequest) => {
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return req.headers["x-real-ip"]?.trim() || "local";
};

/**
 * Simple in-memory fixed-window limiter. Call `check` before doing work, `fail` when an attempt
 * fails (or on one-shot endpoints), and `reset` on success so valid sign-ins never lock a user out.
 */
export const createRateLimiter = ({ max, windowMs }: { max: number; windowMs: number }) => {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  const prune = (now: number) => {
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= now) buckets.delete(key);
    }
  };

  const check = (key: string): number | undefined => {
    const now = Date.now();
    const current = buckets.get(key);
    if (!current || current.resetAt <= now) return undefined;
    return current.count >= max
      ? Math.max(1, Math.ceil((current.resetAt - now) / 1000))
      : undefined;
  };

  const fail = (key: string): number | undefined => {
    const now = Date.now();
    if (buckets.size > 500) prune(now);
    const current = buckets.get(key);
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return undefined;
    }
    current.count += 1;
    return current.count >= max
      ? Math.max(1, Math.ceil((current.resetAt - now) / 1000))
      : undefined;
  };

  const reset = (key: string) => {
    buckets.delete(key);
  };

  const hit = (key: string): number | undefined => {
    const blocked = check(key);
    if (blocked !== undefined) return blocked;
    fail(key);
    return undefined;
  };

  return { check, fail, reset, hit };
};
