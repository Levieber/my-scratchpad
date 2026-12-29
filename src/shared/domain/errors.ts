import { MAX_PINS } from "@/modules/notes/domain/pins";

import type { Problem } from "./problems";
import { isRuleName, type Said } from "./rules";

/**
 * Every error the API can answer with. Responses carry the stable `error` code for programs to
 * branch on, plus an English `message` for people and agents reading raw responses. A client that
 * shows errors in another language words them from the code and any `rule` sent with it (shared/domain/rules.ts), never from the message.
 */
export const ERROR_MESSAGES = {
  invalidJson: "Request body is not valid JSON",
  invalidBody: "Request body has the wrong shape",
  unsupportedMediaType: "Unsupported media type",
  emptyNote: "Provide a body or a title",
  emptyAppend: "Provide text to append",
  invalidParam: "A query parameter has the wrong shape",
  unauthorized: "Missing or invalid bearer token or session",
  forbidden:
    "Refused: a signed-in browser can change data only from this server's own pages, or the credential lacks the scope the route needs (the message names it)",
  sessionNotFound: "No signed-in session has this id",
  grantNotFound: "No connected app has this id",
  redirectNotFound: "No trusted redirect URI has this id",
  tokenNotFound: "No personal access token has this id",
  inviteNotFound: "Invite link not found or revoked",
  inviteExpired: "This invite link has expired or has already been used",
  resetNotFound: "Password reset link not found or no longer valid",
  resetExpired: "This password reset link has expired or has already been used",
  usernameTaken: "That username is already taken",
  setupClosed: "Initial setup has already been completed",
  userNotFound: "User not found",
  lastAdmin: "Cannot remove the last active admin",
  tooManyRequests: "Too many attempts; try again later",
  invalidAuthorization:
    "The app's sign-in request is not valid (the message says what is wrong with it)",
  noteNotFound: "Note not found",
  templateNotFound: "No note tagged kind:template has this id or title",
  ambiguousTemplate:
    "More than one template has this title; use the id of the one you mean (the list of templates has them)",
  recurringNotFound:
    "No live template has a readable every: cycle and next: date, so it is not a recurring note",
  recurringTargetMissing:
    "The recurring note's into: names no live page, so there is nowhere to make the note",
  noteExists: "A note with this id already exists",
  noteChanged: "The note changed since the version in If-Match; fetch it and merge",
  matchNotFound: "An edit's old text isn't in the note; nothing was changed",
  ambiguousMatch:
    "An edit's old text is in the note more than once; add context to it, or send replace_all: true",
  sectionNotFound: "The note has no section with this name; its outline lists them",
  revisionNotFound: "Revision not found",
  activityNotFound: "No activity entry has this id; nothing was changed",
  viewNotFound: "View not found",
  viewExists: "A view with this name already exists",
  viewNameInTrash:
    "A view in the trash has this name: restore it, or delete it permanently to use the name",
  invalidParent:
    "The parent must be an existing note, and neither the note itself nor a page under it",
  invalidLayout: "Unknown layout",
  invalidFormula: "A total's formula can't be read; the message says where",
  invalidViewOptions: "A view's options have the wrong shape",
  pinLimit: `At most ${MAX_PINS} notes can be pinned; unpin one first`,
  shareNotFound: "Nothing is shared at this link: it was revoked, or the note was deleted",
  shareExposed:
    "Hosts may have logged this link's secret, so it can't be made private: renew the link instead",
  invalidImport: "The file is not an export archive, or a part of it has the wrong shape",
  unsupportedFormat: "The archive is from a newer version than this server reads",
  noteTooLarge: "The note would grow past the size limit; nothing was changed",
  payloadTooLarge: "Request body is larger than this server accepts",
  backupNotFound: "No backup has this name",
  backupsDisabled: "Backups are not configured on this server",
  backupsUnavailable: "The backup bucket can't be reached right now",
  fileNotFound: "File not found",
  fileExists: "Another file has this id",
  fileInUse: "A note still uses this file: take it out of the note first",
  fileTooLarge: "The file is larger than this server accepts",
  fileTypeRefused: "This type of file can't be attached",
  fileQuotaReached: "There is no space left for this file",
  imageUnreadable: "The image can't be read as PNG, JPEG, WebP or GIF",
  emptyFile: "The file is empty",
  uploadNotFound: "No upload under way has this id",
  uploadIncomplete: "Parts of the file are still missing",
  uploadDamaged: "The parts don't make the file that was announced: send them again",
  filesDisabled: "Uploading files is not configured on this server",
  filesUnavailable: "Files can't be reached right now",
  componentNotFound: "No component has this name; GET /api/components lists them",
  docsPageNotFound: "No documentation page has this name; GET /api/docs lists them",
  notFound: "No such endpoint",
  methodNotAllowed: "Method not allowed",
  internal: "Internal error",
  unavailable: "The database is not reachable",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

/**
 * `rule` and `params` name what `message` says beyond the code (shared/domain/rules.ts); `position` is
 * where in a formula the error is (`invalidFormula`), counted in characters.
 */
export type ErrorBody = Said & {
  error: ErrorCode;
  message: string;
  position?: number;
  /** The line of formulas `position` counts in, as it was sent. */
  formula?: string;
  /** Every field or parameter that is wrong, `message` being the first one's. */
  problems?: readonly Problem[];
};

/** What an error says beyond its code and message: what a client keeps, to show or pass on. */
export type ErrorDetails = Omit<ErrorBody, "error" | "message">;

export const ERROR_CODES = Object.keys(ERROR_MESSAGES);

export const isErrorCode = (code: string | undefined): code is ErrorCode =>
  code !== undefined && Object.hasOwn(ERROR_MESSAGES, code);

const isProblem = (value: unknown): value is Problem =>
  !!value &&
  typeof value === "object" &&
  "code" in value &&
  typeof value.code === "string" &&
  "message" in value &&
  typeof value.message === "string";

/** Reads an error response of unknown shape (older servers sent only `{ error: <sentence> }`). */
export function readError(data: unknown): ErrorDetails & { code?: string; message?: string } {
  if (!data || typeof data !== "object") return {};
  const code = "error" in data && typeof data.error === "string" ? data.error : undefined;
  const message = "message" in data && typeof data.message === "string" ? data.message : undefined;
  const rule = "rule" in data && typeof data.rule === "string" ? data.rule : undefined;
  const params = "params" in data && Array.isArray(data.params) ? data.params.map(String) : [];
  const within = "within" in data && Array.isArray(data.within) ? data.within.map(String) : [];
  const position =
    "position" in data && typeof data.position === "number" ? data.position : undefined;
  const formula = "formula" in data && typeof data.formula === "string" ? data.formula : undefined;
  const problems =
    "problems" in data && Array.isArray(data.problems) ? data.problems.filter(isProblem) : [];
  return {
    ...(isRuleName(rule) && { rule, ...(params.length > 0 && { params }) }),
    ...(within.length > 0 && { within }),
    ...(position !== undefined && { position }),
    ...(formula !== undefined && { formula }),
    ...(problems.length > 0 && { problems }),
    ...(code !== undefined && { code }),
    ...(message !== undefined && { message }),
  };
}
