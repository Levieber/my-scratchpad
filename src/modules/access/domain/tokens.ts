// Personal access tokens: static credentials for scripts, webhooks, and curl callers that cannot
// speak OAuth 2.1. Pure types and expiry helpers shared by the API, CLI, and PWA.
import type { Scope } from "./scopes";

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

export type TokenAuthorMode = "human" | "token";

export type CreateTokenInput = {
  name: string;
  scopes: Scope[];
  author: TokenAuthorMode;
  client?: string | null | undefined;
  caller?: string | null | undefined;
  expires_in: TokenExpiry;
};

/** A personal access token as `GET /api/tokens` lists it (never carries the secret). */
export type TokenSummary = {
  id: string;
  name: string;
  scopes: Scope[];
  author: string | null;
  client: string | null;
  caller: string | null;
  expires_at: string | null;
  created_at: string;
  last_used_at: string | null;
};

/** Returned once by `POST /api/tokens`. */
export type CreatedToken = TokenSummary & { token: string };
