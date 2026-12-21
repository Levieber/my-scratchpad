// Shared user, role, invite, and auth DTOs and validation rules.
import type { Scope } from "./scopes";

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;
export const USERNAME_PATTERN = /^[a-z0-9._-]+$/;

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export const INVITE_DAYS = 7;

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

export type InviteStatus = "valid" | "used" | "expired";

export type InviteSummary = {
  id: string;
  role_id: string;
  role_name: string;
  role_position: number;
  created_by: string;
  created_by_name: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  status: InviteStatus;
};

export type CreatedInvite = InviteSummary & {
  token: string;
  url: string;
};

export type InvitePreview = {
  role_name: string;
  expires_at: string;
  status: InviteStatus;
};
