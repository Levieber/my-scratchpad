// Password hashing (argon2id), opaque invite tokens, first-run setup tokens, and IP rate-limit keys.
import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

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

const expandIpv6 = (raw: string): string[] | null => {
  const bare = raw.includes("%") ? raw.slice(0, raw.indexOf("%")) : raw;
  const halves = bare.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  let right = halves[1] ? halves[1].split(":").filter(Boolean) : [];
  // Convert trailing dotted-quad IPv4 (e.g. `::ffff:1.2.3.4`) into two 16-bit hextets.
  const last = right.at(-1) ?? (halves.length === 1 ? left.at(-1) : undefined);
  if (last && isIP(last) === 4) {
    const octets = last.split(".").map(Number);
    const pair = [
      ((octets[0]! << 8) | octets[1]!).toString(16),
      ((octets[2]! << 8) | octets[3]!).toString(16),
    ];
    if (halves.length === 2) right = [...right.slice(0, -1), ...pair];
    else return [...left.slice(0, -1), ...pair].map((h) => h.padStart(4, "0"));
  }
  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;
  return [...left, ...Array<string>(missing).fill("0"), ...right].map((h) => h.padStart(4, "0"));
};

/**
 * Normalizes an IP address for rate-limit bucketing: unwraps IPv4-mapped IPv6 (`::ffff:a.b.c.d`)
 * and masks real IPv6 addresses to their `/64` prefix so a single host cannot rotate addresses.
 */
export const normalizeClientIp = (raw: string): string => {
  const trimmed = raw.trim().replace(/^\[([^\]]+)\]$/, "$1");
  const version = isIP(trimmed);
  if (version === 4) return trimmed;
  if (version === 6) {
    const hextets = expandIpv6(trimmed);
    if (!hextets || hextets.length !== 8) return trimmed.toLowerCase();
    // IPv4-mapped IPv6 address (::ffff:a.b.c.d) maps back to its dotted IPv4 address.
    if (hextets.slice(0, 5).every((h) => h === "0000") && hextets[5] === "ffff") {
      const hi = Number.parseInt(hextets[6]!, 16);
      const lo = Number.parseInt(hextets[7]!, 16);
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
    const prefix = hextets.slice(0, 4).map((h) => h.replace(/^0+/, "") || "0");
    return `${prefix.join(":")}::/64`;
  }
  return trimmed || "unknown";
};

/**
 * Best-effort client key for rate limiting behind a single proxy. Reads `CF-Connecting-IP` only
 * when `trustCfProxy` is enabled (`PAD_TRUST_CF_PROXY=1`), reads the right-most `X-Forwarded-For`
 * hop appended by the edge proxy (ignoring client-spoofed left-most entries), and masks IPv6 to
 * `/64`.
 */
export const clientKey = (req: HttpServerRequest.HttpServerRequest, trustCfProxy = false) => {
  if (trustCfProxy) {
    const cf = req.headers["cf-connecting-ip"]?.trim();
    if (cf) return normalizeClientIp(cf);
  }
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const edgeHop = hops.at(-1);
    if (edgeHop) return normalizeClientIp(edgeHop);
  }
  const realIp = req.headers["x-real-ip"]?.trim();
  if (realIp) return normalizeClientIp(realIp);
  return "local";
};
