import type { BackupList, BackupRunResult } from "@/shared/backups";
import type {
  AuthorizationRequest,
  ConnectedApp,
  OAuthRedirects,
  UserRedirect,
} from "@/shared/oauth";
import { LINK_HEADER } from "@/shared/pages";
import type { Session } from "@/shared/sessions";
import type { CreatedToken, CreateTokenInput, TokenSummary } from "@/shared/tokens";
import type {
  AuthStatus,
  CreatedInvite,
  InvitePreview,
  InviteSummary,
  RoleSummary,
  SessionUser,
  UserSummary,
} from "@/shared/users";

type Send = <T>(
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => Promise<T>;

/** Who every request writes as: the person, in the PWA. A signed-in browser is that anyway. */
export const AS_PERSON = { "x-pad-author": "human", "x-pad-client": "pwa" };

/** The person's answer to an app, and who its changes are recorded as: them, or a name. */
export type ConsentAnswer = { decision: "allow" | "deny"; as: "human" | "app"; author: string };

/** Who has access: auth/setup, sessions, users, roles, invites, and OAuth grants/consent. */
export const accessApi = (req: Send) => ({
  signIn: (username: string, password: string) =>
    req<void>("POST", "/api/session", { username, password }),
  authStatus: () => req<AuthStatus>("GET", "/api/auth/status"),
  setupOwner: (body: { setup_token: string; username: string; password: string; name?: string }) =>
    req<SessionUser>("POST", "/api/auth/setup", body),
  sessionInfo: () => req<{ expires_at: string; user: SessionUser }>("GET", "/api/session"),
  sessions: () => req<Session[]>("GET", "/api/sessions"),
  revokeSession: (id: string) => req<void>("DELETE", `/api/sessions/${id}`),
  users: () => req<UserSummary[]>("GET", "/api/users"),
  removeUser: (id: string, purge = false) =>
    req<void>("DELETE", `/api/users/${encodeURIComponent(id)}${purge ? "?purge=true" : ""}`),
  leaveAccount: (purge = false) => req<void>("DELETE", `/api/account${purge ? "?purge=true" : ""}`),
  roles: () => req<RoleSummary[]>("GET", "/api/roles"),
  invites: () => req<InviteSummary[]>("GET", "/api/invites"),
  createInvite: (role_id: string) => req<CreatedInvite>("POST", "/api/invites", { role_id }),
  revokeInvite: (id: string) => req<void>("DELETE", `/api/invites/${id}`),
  previewInvite: (token: string) =>
    req<InvitePreview>("GET", "/api/invites/preview", undefined, { [LINK_HEADER]: token }),
  acceptInvite: (token: string, body: { username: string; password: string; name?: string }) =>
    req<SessionUser>("POST", "/api/invites/accept", body, { [LINK_HEADER]: token }),
  /** What an app's sign-in request (the page's own query string) asks, as the server checked it. */
  authorization: (query: string) =>
    req<AuthorizationRequest>("GET", `/api/oauth/authorization${query}`),
  /** Allows or denies it: where to send the browser next. */
  answerAuthorization: (query: string, { decision, as, author }: ConsentAnswer) =>
    req<{ redirect_to: string }>("POST", "/api/oauth/authorization", {
      ...Object.fromEntries(new URLSearchParams(query)),
      decision,
      as,
      author,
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
