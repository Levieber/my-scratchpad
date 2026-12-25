// Shared user, role, invite, and auth DTOs and validation rules.
import type { Scope } from "./scopes";

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;
export const USERNAME_PATTERN = /^[a-z0-9._-]+$/;

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export const INVITE_DAYS = 7;

/** Short: a reset link opens an account that exists, and is asked for by someone waiting for it. */
export const RESET_MINUTES = 60;
export const RESET_LASTS_MS = RESET_MINUTES * 60 * 1000;

/** How long a removed account's data is kept, and so how long it can be restored. */
export const REMOVED_DAYS = 30;
const REMOVED_MS = REMOVED_DAYS * 24 * 60 * 60 * 1000;

/** When an account removed at `deletedAt` is erased. */
export const erasedAt = (deletedAt: string) =>
  new Date(Date.parse(deletedAt) + REMOVED_MS).toISOString();

/** Accounts removed at or before this are due to be erased at `now`, and past restoring. */
export const erasureCutoff = (now: number) => new Date(now - REMOVED_MS).toISOString();

/** Trim and lowercase so usernames behave consistently across storage and lookups. */
export const normalizeUsername = (value: string) => value.trim().toLowerCase();

export const isValidUsername = (value: string) =>
  value.length >= USERNAME_MIN && value.length <= USERNAME_MAX && USERNAME_PATTERN.test(value);

export const isValidPassword = (value: string) =>
  value.length >= PASSWORD_MIN && value.length <= PASSWORD_MAX;

export type AuthStatus = {
  needs_setup: boolean;
};

export type RoleSummary = {
  id: string;
  name: string;
  position: number;
  scopes: Scope[];
};

export type UserSummary = {
  id: string;
  name: string;
  username: string | null;
  role_id: string;
  role_name: string;
  role_position: number;
  created_at: string;
};

export type SessionUser = UserSummary & {
  scopes: Scope[];
};

/** Whether a single-use link, an invite's or a password reset's, can still be used. */
export const linkStatus = (
  { used_at, expires_at }: { used_at: string | null; expires_at: string },
  now: string,
): "valid" | "used" | "expired" =>
  used_at !== null ? "used" : expires_at <= now ? "expired" : "valid";
