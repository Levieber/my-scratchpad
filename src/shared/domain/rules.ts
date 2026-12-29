import { TOKEN_SCOPES } from "@/modules/access/domain/scopes";
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
} from "@/modules/access/domain/users";
// What a refusal says beyond its code, by name: the server writes `message` from these, and a
// client in another language words the same rule from its own table. Without Effect, so the PWA
// can load it.
import { DOCS_LANGS } from "@/modules/docs/domain/docs";
import { REPORTED_STEPS } from "@/modules/docs/domain/onboarding";
import { FILE_NAME_MAX } from "@/modules/files/domain/files";
import { FORMULA_RULES } from "@/modules/formulas/domain/formula-rules";
import { MAX_PINS } from "@/modules/notes/domain/pins";
import { LEGACY_KINDS } from "@/modules/notes/domain/reference";
import { SHARE_ADDRESSES } from "@/modules/sharing/domain/share-address";

import { among, clip } from "./closest";

/** `a, b or c`, with the language's own `or`. */
export const oneOf = (names: readonly string[], or: string) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} ${or} ${names.at(-1)}` : (names[0] ?? "");

/** What a person using the app can run into: each has its sentence in every language. */
export const USER_RULES = {
  noteEmpty: () => "needs a body or a title",
  noteMissing: () => "No note with this id",
  pinsFull: () => `At most ${MAX_PINS} notes can be pinned`,
  parentSelf: () => "A note can't be under itself",
  parentMissing: (id: string) => `No note has the id ${id}`,
  parentLoop: () => "That page is under this note already",
  notArchive: () => "Expected a file made by `pad export`: an archive or an array.",
  wrongFormat: (format: string) => `Not a ${format} archive: its format is missing or wrong.`,
  newerVersion: (version: string, newest: string) =>
    `This archive is version ${version}; this server reads up to version ${newest}. Update the server, or export again from one that writes a version it reads.`,
  tooLarge: (bytes: string) => `The import is larger than this server accepts (${bytes} bytes)`,
  fileTooLarge: (bytes: string) => `A file can have at most ${bytes} bytes`,
  imagePixels: (millions: string) => `An image can have at most ${millions} million pixels`,
  fileQuota: (bytes: string) => `Your files would take more than the ${bytes} bytes you have`,
  fileBytesMissing: (name: string) =>
    `The archive lists "${name}" without its contents, and they aren't on this server`,
  filesOff: (name: string) => `This server doesn't keep files, so "${name}" was left out`,
  filesDown: (name: string) =>
    `The server couldn't reach "${name}" now: import the same archive again later`,
  notAFile: () => "Not a file this server can keep: it needs an id, a name and a sha256",
  fileList: () => "files must be a list",
  fileType: (...endings: string[]) =>
    `This type of file can't be attached; use ${oneOf(endings, "or")}`,
  filePart: () => "The file has no such part",
  filePartSize: (bytes: string) => `This part of the file must have ${bytes} bytes`,
  newUpload: () => "An upload needs an id, a name, its size in bytes and its sha256",
  credentialsRequired: () => "username and password are required",
  usernameFormat: () =>
    `username must be ${USERNAME_MIN}-${USERNAME_MAX} characters using letters, digits, dots, underscores, or hyphens`,
  passwordLength: () => `password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters`,
  wrongPassword: () => "The current password is wrong",
  nameRequired: () => "name is required",
  templateAmbiguous: (title: string, ...ids: string[]) =>
    `More than one template is titled "${title}": use the id of the one you mean (${ids.join(", ")})`,
  recurringInto: (into: string) =>
    `into: "${into}" names no live page: fix or remove it, then try again`,
  roleOfRemoved: () => "Cannot remove a user with a role equal to or above your own",
  roleOfRestored: () => "Cannot restore a user with a role equal to or above your own",
  roleOfReset: () => "Cannot reset the password of a user with a role equal to or above your own",
  roleOfInvited: () => "Cannot invite a user to a role equal to or above your own",
  roleOfInvite: () => "Cannot revoke an invite for a role equal to or above your own",
  appUnknown: () => "The app asking isn't registered with this server: connect it again",
  appRedirect: () => "The app asked to be sent back to an address it didn't register",
  appRedirectUntrusted: (uri: string) =>
    `${uri} is not trusted by your account yet: add it under Account & access › Connected apps, or configure PAD_OAUTH_REDIRECTS`,
  appRole: () => "Your role does not hold any of the requested scopes",
  redirectNotAbsolute: (uri: string) => `${uri} is not an absolute URI`,
  redirectFragment: (uri: string) => `${uri} has a fragment`,
  redirectPlainHttp: (uri: string) => `${uri} is http: to a host other than loopback (use https:)`,
  redirectScheme: (uri: string, scheme: string) => `${uri} uses ${scheme}, which no app receives`,
  formRequired: () => "Required",
  formNumber: () => "Enter a number, like 42.5",
  formCurrency: () => "Write the currency too, like brl-42.50",
  formAmount: () => "Enter an amount, like 42.50 or brl-42.50",
  formDate: () => "Enter a date as YYYY-MM-DD",
  formChoice: (...choices: string[]) => `Choose one of ${choices.join(", ")}`,
  formEmail: () => "Enter an email address",
  formPageAmbiguous: (title: string) => `Several notes are titled “${title}”: use its id as into`,
  noteAmbiguous: (title: string) => `Several notes are titled “${title}”: use its id`,
  noteUntitled: (title: string) => `No note is titled “${title}”`,
};

/**
 * What only a request, a file or a formula written by hand gets wrong. The app's own controls
 * don't let it happen, so it has one wording, in English: someone meeting one of these while using
 * the app's controls has found a control to fix, not a text to translate.
 */
const DETAIL_RULES = {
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
  notAnObject: () => "Expected a JSON object",
  notANote: () => "not a note object",
  notAnActivity: () => "not an activity object",
  kind: () => `kind must be one of: ${LEGACY_KINDS.join(", ")}`,
  viewId: () => "id must be a string",
  viewNameQuery: () => "name and query must be non-empty strings",
  pinNoteId: () => "note_id must be a string",
  noteList: () => "notes must be a list",
  viewList: () => "views must be a list",
  pinList: () => "pins must be a list",
  activityList: () => "activity must be a list",
  fileName: () =>
    `name must be a file's name: 1-${FILE_NAME_MAX} characters, without slashes or control characters`,
  badVersion: () => "The archive's version must be a whole number.",
  credentialsType: () => "username and password must be strings",
  passwordsType: () => "current_password and new_password must be strings",
  setupTokenType: () => "setup_token must be a string",
  notText: (field: string) => `${field} must be a string`,
  emptyText: (field: string) => `${field} must be a non-empty string`,
  notBoolean: (field: string) => `${field} must be a boolean`,
  notObject: (field: string) => `${field} must be an object`,
  notTrueOrFalse: (field: string) => `${field} must be true or false`,
  notRevisionId: (field: string) => `${field} must be a revision id`,
  notCount: (field: string) => `${field} must be a whole number, 1 or more`,
  notOffset: (field: string) => `${field} must be a whole number, 0 or more`,
  linksById: () => "links must be id",
  sectionOrLines: () => "Pass either section or lines, not both",
  sectionMissing: () =>
    "No section of the note has this name; GET /api/notes/{id}/outline lists their names",
  sectionRepeated: (count: string) =>
    `${count} sections of the note have this heading; GET /api/notes/{id}/outline lists a name for each`,
  linesParam: () =>
    "lines must be a line's number, counted from 1, or a range: 12-40, or 12- to the end",
  linesPastEnd: (total: string) => `The note ends at line ${total}`,
  charPastEnd: (total: string) => `from_char is past the end: there are ${total} characters`,
  notDateTime: (field: string) => `${field} must be an ISO date-time`,
  contentType: (type: string, ...accepted: string[]) =>
    `Unsupported Content-Type "${type}"; send ${oneOf(accepted, "or")}`,
  shareAddress: () => `address must be ${oneOf(SHARE_ADDRESSES, "or")}`,
  objectOrNothing: () => "send an object, or nothing",
  templateOnEdit: () => "template and now apply only when creating a note",
  templateNow: () => "now must be an ISO date and time",
  noEdits: () => "edits must be a non-empty array",
  editMissing: (index: string) => `edits[${index}]: its old text isn't in the note`,
  editRepeated: (index: string, count: string) =>
    `edits[${index}]: its old text is in the note ${count} times`,
  entryIds: () => "ids must be a non-empty array of entry ids",
  timeZone: () => "tz must be an IANA time zone name",
  docsLang: () => `lang must be ${oneOf(DOCS_LANGS, "or")}`,
  onboardingEmpty: () => "send dismissed, done or both",
  onboardingDone: () => `done must be an array of ${oneOf(REPORTED_STEPS, "or")}`,
  playgroundShape: () =>
    "send body (a note's text), query (a search) or both, and notes, each with a title and optionally tags, body and parent",
  playgroundToday: () => "today must be a date as YYYY-MM-DD",
  playgroundLimit: (most: string, what: string) => `the playground takes at most ${most} ${what}`,
  playgroundParent: (title: string) =>
    `parent must be the title of a note earlier in the list, and "${title}" isn't one`,
  parentParam: () => "parent must be a note id, or none",
  spaceParam: () => "space must be a Space's note id, or none",
  sortParam: () => "sort must be a property name, or - and one for descending",
  groupParam: () => "group must be a prefix ending in :, or month:<property>",
  inputParam: () => "input must be name=value",
  fromOrSince: () => "Pass either from or since, not both",
  propertyParam: (field: string) => `${field} must be a property's name, without ":"`,
  historyOrder: () => "order must be desc or asc",
  historyDay: (field: string) => `${field} must be YYYY-MM-DD or a range such as this-year`,
  viewObject: () => "Expected an object",
  viewLayout: (layouts: string) =>
    `layout must be one of: ${layouts}, or null for the device's own`,
  crossSite: () => "Refused: cross-site request",
  scopeLacking: (scope: string) => `This credential lacks the scope ${scope}`,
  limitedCredential: () => "A credential limited to a tag reads its notes only, not this",
  limitedScope: (scope: string) =>
    `A credential limited to a tag only reads notes and files: it can't hold ${scope}`,
  tokenLimit: () => 'limit must be {"tag": "<tag>"} or null',
  limitTag: () => "limit_tag must be a tag",
  approvalField: (name: string) => `The approval takes no ${name}, so nothing was approved`,
  approvalQuery: () => "The approval goes in the body, not in the address: nothing was approved",
  noSession: () => "This request carries no session",
  tokenScopes: () => "scopes must be a non-empty array of valid non-public scopes",
  tokenScopeUnknown: (scope: string) =>
    `"${clip(scope)}" isn't a scope a token can have. ${among(scope, TOKEN_SCOPES).hint}`,
  tokenScopeNotHeld: (scope: string) =>
    `Cannot grant scope ${scope}: your credential or role does not hold it`,
  tokenExpiry: () => "expires_in must be 1h, 1d, 30d, or never",
  tokenOutlives: () => "Cannot create a token that outlives the credential creating it",
  tokenAuthor: () => "author must be 'human' or 'token'",
  roleUnknown: () => "Unknown role_id",
  appFlow: () => "Only the authorization code flow is supported",
  appPkce: () => "PKCE with code_challenge_method S256 is required",
  appScopes: (scopes: string) => `The app asked for scopes it can't have: ${scopes}`,
  redirectEmpty: () => "redirect_uri must be a non-empty URI",
  viewOptions: (...names: string[]) => `options with the wrong shape: ${names.join(", ")}`,
  formUnknownField: () => "The form has no such field",
  ...FORMULA_RULES,
};

export const RULES = { ...USER_RULES, ...DETAIL_RULES };

export type RuleName = keyof typeof RULES;
export type UserRule = keyof typeof USER_RULES;

/** A rule and what its sentence names, as an error or a failed item carries them. */
export type Said = {
  rule?: RuleName;
  params?: readonly string[];
  /** The names that lead to the fault, outermost first: a total, then each formula it reads. */
  within?: readonly string[];
};

export const isRuleName = (name: string | undefined): name is RuleName =>
  name !== undefined && Object.hasOwn(RULES, name);

/** Whether a person using the app can run into it, so every language has its sentence. */
export const isUserRule = (name: string | undefined): name is UserRule =>
  name !== undefined && Object.hasOwn(USER_RULES, name);

/** `name`'s sentence in `rules`, English or a translation of it. */
export const sayRule = <N extends string>(
  rules: Record<N, (...all: never[]) => string>,
  name: N,
  params: readonly string[] = [],
) => {
  const say = rules[name] as (...all: string[]) => string;
  return say(...params);
};

/** What a refusal says beyond its code: the English sentence, and the rule and params it is made of. */
export type Ruled = Said & { rule: RuleName; message: string };

/** A refusal's `message` in English, with what names it. */
export const ruled = (rule: RuleName, ...params: string[]) => ({
  message: sayRule(RULES, rule, params),
  rule,
  ...(params.length > 0 && { params }),
});

/** `said` one name further in: `name: message`. */
export const prefixed = (name: string, said: Ruled): Ruled => ({
  ...said,
  message: `${name}: ${said.message}`,
  within: [name, ...(said.within ?? [])],
});
