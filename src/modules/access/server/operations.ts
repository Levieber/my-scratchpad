// The operations on invites and access tokens: what each takes, answers and refuses.
import * as Schema from "effect/Schema";

import {
  CreatedInvite,
  CreatedToken,
  InvitePreview,
  InviteSummary,
  NewAccount,
  NewInvite,
  NewToken,
  RemovedUser,
  TokenSummary,
} from "@/modules/access/domain/schemas";
import { described, operation } from "@/modules/docs/server/api/operation";
import { idParam, linkHeader, starterLangParam } from "@/modules/docs/server/api/parts";
import { ruled } from "@/shared/domain/rules";

const NOT_SIGNED_IN = "Not signed in (unauthorized)";
const NO_TOKEN_SCOPE = "Credential lacks tokens:manage:self (forbidden)";
const NO_INVITE = "Invite token not found or revoked (inviteNotFound)";
const RANK = "Role is equal to or above the caller's rank (forbidden)";

export const listTokens = operation({
  id: "listTokens",
  summary: "List your personal access tokens",
  gives: {
    status: 200,
    what: "Tokens belonging to the signed-in user (never includes the secret)",
    as: Schema.Array(TokenSummary),
  },
  refuses: { 401: NOT_SIGNED_IN, 403: NO_TOKEN_SCOPE },
});

export const createToken = operation({
  id: "createToken",
  summary: "Create a personal access token (secret returned once)",
  takes: NewToken,
  rules: {
    body: ruled("notObject", "body"),
    name: ruled("emptyText", "name"),
    scopes: ruled("tokenScopes"),
    expires_in: ruled("tokenExpiry"),
    author: ruled("tokenAuthor"),
  },
  gives: {
    status: 201,
    what: "Created token with its secret shown once",
    as: CreatedToken,
    location: "Path of the created token",
  },
  refuses: {
    400: "Invalid body or unknown scope (invalidBody)",
    401: NOT_SIGNED_IN,
    403: "Requested scope or expiry exceeds caller's credential or role (forbidden)",
  },
});

const revokeToken = operation({
  id: "revokeToken",
  summary: "Revoke a personal access token",
  parameters: [idParam],
  gives: { status: 204, what: "Token revoked" },
  refuses: {
    401: NOT_SIGNED_IN,
    403: NO_TOKEN_SCOPE,
    404: "Token not found (tokenNotFound)",
  },
});

export const listInvites = operation({
  id: "listInvites",
  summary: "List invite links without their secret tokens",
  gives: { status: 200, what: "Invites, newest first", as: Schema.Array(InviteSummary) },
});

export const createInvite = operation({
  id: "createInvite",
  summary: "Create a single-use expiring invite link for a strictly lower-ranked role",
  takes: NewInvite,
  rules: { body: ruled("notText", "role_id") },
  gives: {
    status: 201,
    what: "Created invite with its secret token and URL, returned once",
    as: CreatedInvite,
    location: "The created invite",
  },
  refuses: { 400: "Unknown or missing role_id (invalidBody)", 403: RANK },
});

const revokeInvite = operation({
  id: "revokeInvite",
  summary: "Revoke an unused invite link for a strictly lower-ranked role",
  parameters: [idParam],
  gives: { status: 204, what: "Invite revoked" },
  refuses: { 403: RANK, 404: "No unused invite has this id (inviteNotFound)" },
});

export const previewInvite = operation({
  id: "previewInvite",
  summary: "Preview an invite's role, expiry, and status without revealing secrets",
  open: true,
  parameters: [linkHeader],
  gives: { status: 200, what: "Invite preview", as: InvitePreview },
  refuses: { 404: NO_INVITE },
});

export const acceptInvite = operation({
  id: "acceptInvite",
  summary: "Accept a single-use invite, create the user, and sign in",
  open: true,
  parameters: [linkHeader, starterLangParam],
  takes: NewAccount,
  rules: { body: ruled("credentialsType") },
  gives: { status: 201, what: "Account created and signed in", location: "The current session" },
  refuses: {
    400: "Invalid credentials (invalidBody, invalidJson)",
    403: "Sent by another site's page (forbidden)",
    404: NO_INVITE,
    409: "Username already taken (usernameTaken)",
    410: "Invite expired or already used (inviteExpired)",
    429: "Too many accept attempts (tooManyRequests)",
  },
});

export const listRemovedUsers = operation({
  id: "listRemovedUsers",
  summary: "List removed accounts that can still be restored, with when each is erased",
  gives: {
    status: 200,
    what: "Removed accounts, the next to be erased first",
    as: Schema.Array(RemovedUser),
  },
  refuses: { 401: NOT_SIGNED_IN, 403: "Credential lacks users:remove:all (forbidden)" },
});

const restoreUser = operation({
  id: "restoreUser",
  summary: "Restore a removed lower-ranked account within 30 days",
  description:
    "Its notes, history, views, pins and password are back. Its sessions, connected apps, access tokens, share links and earlier backups are not; new backups start again.",
  parameters: [idParam],
  gives: { status: 204, what: "Account restored" },
  refuses: {
    401: NOT_SIGNED_IN,
    403: "Credential lacks users:remove:all or target role is equal/higher (forbidden)",
    404: "No removed account that can still be restored has this id (userNotFound)",
  },
});

export const removedUserPaths = {
  "/api/users/removed": described({ get: listRemovedUsers }),
  "/api/users/{id}/restore": described({ post: restoreUser }),
};

export const tokenPaths = {
  "/api/tokens": described({ get: listTokens, post: createToken }),
  "/api/tokens/{id}": described({ delete: revokeToken }),
};

export const invitePaths = {
  "/api/invites": described({ get: listInvites, post: createInvite }),
  "/api/invites/{id}": described({ delete: revokeInvite }),
  "/api/invites/preview": described({ get: previewInvite }),
  "/api/invites/accept": described({ post: acceptInvite }),
};
