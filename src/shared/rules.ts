// What a refusal says beyond its code, by name: the server writes `message` from these, and a
// client in another language words the same rule from its own table. Without Effect, so the PWA
// can load it.
import { FORMULA_RULES } from "./formula-rules";
import { MAX_PINS } from "./pins";
import { LEGACY_KINDS, REFERENCE_TAG } from "./reference";
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME_MAX, USERNAME_MIN } from "./users";

/** `a, b or c`, with the language's own `or`. */
export const oneOf = (names: readonly string[], or: string) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} ${or} ${names.at(-1)}` : (names[0] ?? "");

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
  // What a request sends: `field` as the body or the query names it.
  notText: (field: string) => `${field} must be a string`,
  emptyText: (field: string) => `${field} must be a non-empty string`,
  notBoolean: (field: string) => `${field} must be a boolean`,
  notObject: (field: string) => `${field} must be an object`,
  notTrueOrFalse: (field: string) => `${field} must be true or false`,
  notRevisionId: (field: string) => `${field} must be a revision id`,
  notDateTime: (field: string) => `${field} must be an ISO date-time`,
  contentType: (type: string, ...accepted: string[]) =>
    `Unsupported Content-Type "${type}"; send ${oneOf(accepted, "or")}`,
  objectOrNothing: () => "send an object, or nothing",
  kindRetired: () =>
    `kind must be one of: ${LEGACY_KINDS.join(", ")} (or none: it is retired; use the tag #${REFERENCE_TAG})`,
  templateOnEdit: () => "template and now apply only when creating a note",
  templateNow: () => "now must be an ISO date and time",
  noEdits: () => "edits must be a non-empty array",
  editMissing: (index: string) => `edits[${index}]: its old text isn't in the note`,
  editRepeated: (index: string, count: string) =>
    `edits[${index}]: its old text is in the note ${count} times`,
  entryIds: () => "ids must be a non-empty array of entry ids",
  nameRequired: () => "name is required",
  timeZone: () => "tz must be an IANA time zone name",
  parentParam: () => "parent must be a note id, or none",
  spaceParam: () => "space must be a Space's note id, or none",
  sortParam: () => "sort must be a property name, or - and one for descending",
  groupParam: () => "group must be a prefix ending in :, or month:<property>",
  inputParam: () => "input must be name=value",
  fromOrSince: () => "Pass either from or since, not both",
  propertyParam: (field: string) => `${field} must be a property's name, without ":"`,
  historyOrder: () => "order must be desc or asc",
  historyLimit: () => "limit must be a positive whole number",
  historyDay: (field: string) => `${field} must be YYYY-MM-DD or a range such as this-year`,
  viewObject: () => "Expected an object",
  viewLayout: (layouts: string) =>
    `layout must be one of: ${layouts}, or null for the device's own`,
  templateAmbiguous: (title: string, ...ids: string[]) =>
    `More than one template is titled "${title}": use the id of the one you mean (${ids.join(", ")})`,
  recurringInto: (into: string) =>
    `into: "${into}" names no live page: fix or remove it, then try again`,
  // Who may do what.
  crossSite: () => "Refused: cross-site request",
  scopeLacking: (scope: string) => `This credential lacks the scope ${scope}`,
  noSession: () => "This request carries no session",
  tokenScopes: () => "scopes must be a non-empty array of valid non-public scopes",
  tokenScopeNotHeld: (scope: string) =>
    `Cannot grant scope ${scope}: your credential or role does not hold it`,
  tokenExpiry: () => "expires_in must be 1h, 1d, 30d, or never",
  tokenOutlives: () => "Cannot create a token that outlives the credential creating it",
  tokenAuthor: () => "author must be 'human' or 'token'",
  roleUnknown: () => "Unknown role_id",
  roleOfRemoved: () => "Cannot remove a user with a role equal to or above your own",
  roleOfInvited: () => "Cannot invite a user to a role equal to or above your own",
  roleOfInvite: () => "Cannot revoke an invite for a role equal to or above your own",
  // An app's request to sign in, and where it may send the person back.
  appUnknown: () => "The app asking isn't registered with this server: connect it again",
  appRedirect: () => "The app asked to be sent back to an address it didn't register",
  appRedirectUntrusted: (uri: string) =>
    `${uri} is not trusted by your account yet: add it under Account & access › Connected apps, or configure PAD_OAUTH_REDIRECTS`,
  appFlow: () => "Only the authorization code flow is supported",
  appPkce: () => "PKCE with code_challenge_method S256 is required",
  appScopes: (scopes: string) => `The app asked for scopes it can't have: ${scopes}`,
  appRole: () => "Your role does not hold any of the requested scopes",
  redirectEmpty: () => "redirect_uri must be a non-empty URI",
  redirectNotAbsolute: (uri: string) => `${uri} is not an absolute URI`,
  redirectFragment: (uri: string) => `${uri} has a fragment`,
  redirectPlainHttp: (uri: string) => `${uri} is http: to a host other than loopback (use https:)`,
  redirectScheme: (uri: string, scheme: string) => `${uri} uses ${scheme}, which no app receives`,
  viewOptions: (...names: string[]) => `options with the wrong shape: ${names.join(", ")}`,
  // A form's answers, and the note a block names.
  formUnknownField: () => "The form has no such field",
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
  ...FORMULA_RULES,
};

export type RuleName = keyof typeof RULES;

/** A rule and what its sentence names, as an error or a failed item carries them. */
export type Said = {
  rule?: RuleName;
  params?: readonly string[];
  /** The names that lead to the fault, outermost first: a total, then each formula it reads. */
  within?: readonly string[];
};

export const isRuleName = (name: string | undefined): name is RuleName =>
  name !== undefined && Object.hasOwn(RULES, name);

/** `name`'s sentence in `rules`, English or a translation of it. */
export const sayRule = (rules: typeof RULES, name: RuleName, params: readonly string[] = []) => {
  const say: (...all: string[]) => string = rules[name];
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

/** A refusal in `rules`' language, after the names it is within. */
export const wordRule = (
  rules: typeof RULES,
  said: {
    rule: RuleName;
    params?: readonly string[] | undefined;
    within?: readonly string[] | undefined;
  },
) => [...(said.within ?? []), sayRule(rules, said.rule, said.params)].join(": ");

/** `said` one name further in: `name: message`. */
export const prefixed = (name: string, said: Ruled): Ruled => ({
  ...said,
  message: `${name}: ${said.message}`,
  within: [name, ...(said.within ?? [])],
});
