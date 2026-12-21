// What a refusal says beyond its code, by name: the server writes `message` from these, and a
// client in another language words the same rule from its own table. Without Effect, so the PWA
// can load it.
import { MAX_PINS } from "./pins";
import { LEGACY_KINDS } from "./reference";
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME_MAX, USERNAME_MIN } from "./users";

export const RULES = {
  // One per field of an item, named as the field is.
  id: () => "id must be 8-64 letters, digits, '-' or '_'",
  title: () => "title must be a string",
  body: () => "body must be a string",
  tags: () => "tags must be an array of strings",
  author: () => "author must be a string",
  created_at: () => "created_at must be a date",
  updated_at: () => "updated_at must be a date",
  revisions: () => "revisions must be a list of {title, body, tags, kind, author, updated_at}",
  parent_id: () => "parent_id must be a note's id or null",
  deleted_at: () => "deleted_at must be a date or null",
  layout: () => "layout must be a string or null",
  options: () => "options must be an object",
  pinned_at: () => "pinned_at must be a date",
  action: () => "action must be a known activity action",
  target: () => "target must be a string",
  detail: () =>
    "detail must be null or a {revision_index, previous_parent_id, previous, via} object",
  reviewed_at: () => "reviewed_at must be a date or null",
  // An item as a whole.
  notAnObject: () => "Expected a JSON object",
  notANote: () => "not a note object",
  notAnActivity: () => "not an activity object",
  kind: () => `kind must be one of: ${LEGACY_KINDS.join(", ")}`,
  noteEmpty: () => "needs a body or a title",
  viewId: () => "id must be a string",
  viewNameQuery: () => "name and query must be non-empty strings",
  pinNoteId: () => "note_id must be a string",
  noteMissing: () => "No note with this id",
  pinsFull: () => `At most ${MAX_PINS} notes can be pinned`,
  parentSelf: () => "A note can't be under itself",
  parentMissing: (id: string) => `No note has the id ${id}`,
  parentLoop: () => "That page is under this note already",
  // A whole part, or the whole file.
  noteList: () => "notes must be a list",
  viewList: () => "views must be a list",
  pinList: () => "pins must be a list",
  activityList: () => "activity must be a list",
  notArchive: () => "Expected a file made by `pad export`: an archive or an array.",
  wrongFormat: (format: string) => `Not a ${format} archive: its format is missing or wrong.`,
  badVersion: () => "The archive's version must be a whole number.",
  newerVersion: (version: string, newest: string) =>
    `This archive is version ${version}; this server reads up to version ${newest}. Update the server, or export again from one that writes a version it reads.`,
  tooLarge: (bytes: string) => `The import is larger than this server accepts (${bytes} bytes)`,
  // Auth & credentials.
  credentialsType: () => "username and password must be strings",
  credentialsRequired: () => "username and password are required",
  setupTokenType: () => "setup_token must be a string",
  usernameFormat: () =>
    `username must be ${USERNAME_MIN}-${USERNAME_MAX} characters using letters, digits, dots, underscores, or hyphens`,
  passwordLength: () => `password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters`,
};

export type RuleName = keyof typeof RULES;

/** A rule and what its sentence names, as an error or a failed item carries them. */
export type Said = { rule?: RuleName; params?: readonly string[] };

export const isRuleName = (name: string | undefined): name is RuleName =>
  name !== undefined && Object.hasOwn(RULES, name);

/** `name`'s sentence in `rules`, English or a translation of it. */
export const sayRule = (rules: typeof RULES, name: RuleName, params: readonly string[] = []) => {
  const say: (...all: string[]) => string = rules[name];
  return say(...params);
};

/** A refusal's `message` in English, with what names it. */
export const ruled = (rule: RuleName, ...params: string[]) => ({
  message: sayRule(RULES, rule, params),
  rule,
  ...(params.length > 0 && { params }),
});
