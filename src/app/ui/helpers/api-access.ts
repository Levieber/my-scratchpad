import { params } from "@/app/ui/helpers/api-query";
import {
  AUTHORIZATION_FIELDS,
  type AuthorizationRequest,
  type ConnectedApp,
  type OAuthRedirects,
  type UserRedirect,
} from "@/modules/access/domain/oauth";
import type {
  CreateTokenInput,
  CreatedInvite,
  CreatedReset,
  CreatedToken,
  InvitePreview,
  InviteSummary,
  OpenReset,
  RemovedUser,
  ResetPreview,
  TokenSummary,
} from "@/modules/access/domain/schemas";
import type { Session } from "@/modules/access/domain/sessions";
import type {
  AuthStatus,
  RoleSummary,
  SessionUser,
  UserSummary,
} from "@/modules/access/domain/users";
import type { BackupList, BackupRunResult } from "@/modules/data/domain/backups";
import type { Onboarding, OnboardingPatch, StarterResult } from "@/modules/docs/domain/onboarding";
import { LINK_HEADER } from "@/shared/domain/pages";
import { lang } from "@/shared/ui/helpers/lang";

type Send = <T>(
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => Promise<T>;

/** Who every request writes as: the person, in the PWA. A signed-in browser is that anyway. */
export const AS_PERSON = { "x-pad-author": "human", "x-pad-client": "pwa" };

/** The person's answer to an app, and who its changes are recorded as: them, or a name. */
export type ConsentAnswer = {
  decision: "allow" | "deny";
  as: "human" | "app";
  author: string;
  /** The tag it is limited to, or null for none; left out when it can't be limited. */
  limit_tag?: string | null;
};

/** Who has access: auth/setup, sessions, users, roles, invites, OAuth grants/consent; an account's first steps. */
export const accessApi = (req: Send) => ({
  signIn: (username: string, password: string) =>
    req<void>("POST", "/api/session", { username, password }),
  authStatus: () => req<AuthStatus>("GET", "/api/auth/status"),
  // A new account's starter notes are written in the language its person reads the app in.
  setupOwner: (body: { setup_token: string; username: string; password: string; name?: string }) =>
    req<SessionUser>("POST", `/api/auth/setup?${params({ lang })}`, body),
  sessionInfo: () => req<{ expires_at: string; user: SessionUser }>("GET", "/api/session"),
  sessions: () => req<Session[]>("GET", "/api/sessions"),
  revokeSession: (id: string) => req<void>("DELETE", `/api/sessions/${id}`),
  users: () => req<UserSummary[]>("GET", "/api/users"),
  removeUser: (id: string, purge = false) =>
    req<void>("DELETE", `/api/users/${encodeURIComponent(id)}${purge ? "?purge=true" : ""}`),
  removedUsers: () => req<RemovedUser[]>("GET", "/api/users/removed"),
  restoreUser: (id: string) => req<void>("POST", `/api/users/${encodeURIComponent(id)}/restore`),
  leaveAccount: (current_password: string, purge = false) =>
    req<void>("DELETE", `/api/account${purge ? "?purge=true" : ""}`, { current_password }),
  changePassword: (current_password: string, new_password: string) =>
    req<void>("PUT", "/api/account/password", { current_password, new_password }),
  roles: () => req<RoleSummary[]>("GET", "/api/roles"),
  invites: () => req<InviteSummary[]>("GET", "/api/invites"),
  createInvite: (role_id: string) => req<CreatedInvite>("POST", "/api/invites", { role_id }),
  revokeInvite: (id: string) => req<void>("DELETE", `/api/invites/${id}`),
  previewInvite: (token: string) =>
    req<InvitePreview>("GET", "/api/invites/preview", undefined, { [LINK_HEADER]: token }),
  acceptInvite: (token: string, body: { username: string; password: string; name?: string }) =>
    req<SessionUser>("POST", `/api/invites/accept?${params({ lang })}`, body, {
      [LINK_HEADER]: token,
    }),
  createReset: (id: string) =>
    req<CreatedReset>("POST", `/api/users/${encodeURIComponent(id)}/password-reset`),
  resets: () => req<OpenReset[]>("GET", "/api/password-resets"),
  revokeReset: (id: string) =>
    req<void>("DELETE", `/api/users/${encodeURIComponent(id)}/password-reset`),
  previewReset: (token: string) =>
    req<ResetPreview>("GET", "/api/password-resets/preview", undefined, { [LINK_HEADER]: token }),
  acceptReset: (token: string, password: string) =>
    req<void>("POST", "/api/password-resets/accept", { password }, { [LINK_HEADER]: token }),
  onboarding: () => req<Onboarding>("GET", "/api/onboarding"),
  updateOnboarding: (patch: OnboardingPatch) => req<Onboarding>("PATCH", "/api/onboarding", patch),
  addStarterNotes: () => req<StarterResult>("POST", `/api/onboarding/starter?${params({ lang })}`),
  /** What an app's sign-in request (the page's own query string) asks, as the server checked it. */
  authorization: (query: string) =>
    req<AuthorizationRequest>("GET", `/api/oauth/authorization${query}`),
  /** Allows or denies it: where to send the browser next. */
  answerAuthorization: (query: string, answer: ConsentAnswer) =>
    req<{ redirect_to: string }>("POST", "/api/oauth/authorization", {
      ...Object.fromEntries(
        [...new URLSearchParams(query)].filter(([name]) => AUTHORIZATION_FIELDS.includes(name)),
      ),
      ...answer,
    }),
  grants: () => req<ConnectedApp[]>("GET", "/api/oauth/grants"),
  revokeGrant: (id: string) => req<void>("DELETE", `/api/oauth/grants/${id}`),
  redirects: () => req<OAuthRedirects>("GET", "/api/oauth/redirects"),
  addRedirect: (redirect_uri: string) =>
    req<UserRedirect>("POST", "/api/oauth/redirects", { redirect_uri }),
  removeRedirect: (id: string) =>
    req<void>("DELETE", `/api/oauth/redirects/${encodeURIComponent(id)}`),
  tokens: () => req<TokenSummary[]>("GET", "/api/tokens"),
  createToken: (input: CreateTokenInput) => req<CreatedToken>("POST", "/api/tokens", input),
  revokeToken: (id: string) => req<void>("DELETE", `/api/tokens/${encodeURIComponent(id)}`),
  backups: () => req<BackupList>("GET", "/api/backups"),
  runBackup: () => req<BackupRunResult>("POST", "/api/backups"),
});
