// Personal access tokens: static credentials for scripts, webhooks, and curl callers that cannot
// speak OAuth 2.1. Their expiry and what one may be given, without Effect, so the PWA can use it.
import { type Ruled, ruled } from "@/shared/domain/rules";

import { type Scope, TOKEN_SCOPES } from "./scopes";

export const TOKEN_EXPIRIES = ["1h", "1d", "30d", "never"] as const;
export type TokenExpiry = (typeof TOKEN_EXPIRIES)[number];

const EXPIRY_MS: Record<Exclude<TokenExpiry, "never">, number> = {
  "1h": 60 * 60 * 1000,
  "1d": 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

export const expiryIso = (expiry: TokenExpiry, nowMs: number): string | null =>
  expiry === "never" ? null : new Date(nowMs + EXPIRY_MS[expiry]).toISOString();

export const isTokenExpiry = (value: unknown): value is TokenExpiry =>
  typeof value === "string" && (TOKEN_EXPIRIES as readonly string[]).includes(value);

/**
 * Whether `text` could be a token of any kind: visible ASCII with no space, which is what the
 * `Authorization: Bearer` header that carries it can hold.
 */
export const canBeToken = (text: string) => /^[\x21-\x7e]+$/.test(text);

/** Why what was sent as a new token's scopes can't be: the first that is none, when one is. */
export const scopesRefusal = (sent: unknown): Ruled => {
  const wrong = Array.isArray(sent)
    ? sent.find((scope) => !(TOKEN_SCOPES as readonly unknown[]).includes(scope))
    : undefined;
  return typeof wrong === "string" ? ruled("tokenScopeUnknown", wrong) : ruled("tokenScopes");
};

type Reach = { scopes: readonly Scope[]; expiresAt: string | null };

/** Why a token can't be made: it may do no more than what makes it, for no longer. */
export const tokenRefusal = (asked: Reach, maker: Reach): Ruled | undefined => {
  const missing = asked.scopes.find((scope) => !maker.scopes.includes(scope));
  if (missing) return ruled("tokenScopeNotHeld", missing);
  const outlives =
    maker.expiresAt !== null && (asked.expiresAt === null || asked.expiresAt > maker.expiresAt);
  return outlives ? ruled("tokenOutlives") : undefined;
};
