// The permissions a credential can hold. A scope is `<resource>:<action>:<modifier>` and is matched
// exactly: `:all` (instance-wide) grants neither `:self` nor `:others`, so a later account or a
// shared Space adds its own scopes without renaming these.

export const SCOPES = [
  "notes:read:self",
  "notes:write:self",
  "notes:delete:self",
  "files:read:self",
  "files:write:self",
  "trash:read:self",
  "trash:restore:self",
  "trash:purge:self",
  "views:read:self",
  "views:write:self",
  "shares:read:self",
  "shares:write:self",
  "activity:read:self",
  "activity:review:self",
  "activity:revert:self",
  "recurring:run:self",
  "export:read:self",
  "import:write:self",
  "sessions:manage:self",
  "grants:manage:self",
  "oauth:approve:self",
  "backups:read:self",
  "backups:write:all",
  "users:read:all",
  "invites:manage:all",
  "users:remove:all",
  "users:reset:all",
  "tokens:manage:self",
  // What anyone may do with no credential: the anonymous principal holds exactly these.
  "health:read:public",
  "shared:read:public",
  "auth:setup:public",
  "session:read:public",
  "session:create:public",
  "session:end:public",
  "invites:read:public",
  "invites:accept:public",
  "passwords:reset:public",
  "oauth:use:public",
] as const;

export type Scope = (typeof SCOPES)[number];

/** The scopes of the anonymous principal: a request that presents no credential. */
export const PUBLIC_SCOPES: ReadonlySet<Scope> = new Set(
  SCOPES.filter((s) => s.endsWith(":public")),
);

/** Default scopes of the seeded `member` role: every personal (`:self`) scope. */
export const MEMBER_SCOPES: readonly Scope[] = SCOPES.filter((s) => s.endsWith(":self"));

/** Default scopes of the seeded `admin` role: every non-public scope. */
export const ADMIN_SCOPES: readonly Scope[] = SCOPES.filter((s) => !s.endsWith(":public"));

/** The scopes a token can be given: a public one needs no token. */
export const TOKEN_SCOPES = SCOPES.filter((s) => !s.endsWith(":public"));

/**
 * Discord-style rank check: a role strictly outranks another only when its numeric position is
 * higher. Equal or lower positions can never manage, revoke, or assign each other.
 */
export const outranks = (actorPosition: number, targetPosition: number) =>
  actorPosition > targetPosition;

/** Intersects requested or granted scopes with the owning user's current role scopes. */
export const intersectScopes = (scopes: readonly Scope[], allowed: readonly Scope[]): Scope[] => {
  const held = new Set(allowed);
  return scopes.filter((scope) => held.has(scope));
};

export type ScopeGroupId =
  | "notes"
  | "trash"
  | "views"
  | "shares"
  | "activity"
  | "data"
  | "account"
  | "admin";

/** Non-public scopes grouped by resource for permission pickers and viewers. */
export const SCOPE_GROUPS: readonly { id: ScopeGroupId; scopes: readonly Scope[] }[] = [
  {
    id: "notes",
    scopes: [
      "notes:read:self",
      "notes:write:self",
      "notes:delete:self",
      "recurring:run:self",
      "files:read:self",
      "files:write:self",
    ],
  },
  { id: "trash", scopes: ["trash:read:self", "trash:restore:self", "trash:purge:self"] },
  { id: "views", scopes: ["views:read:self", "views:write:self"] },
  { id: "shares", scopes: ["shares:read:self", "shares:write:self"] },
  {
    id: "activity",
    scopes: ["activity:read:self", "activity:review:self", "activity:revert:self"],
  },
  { id: "data", scopes: ["export:read:self", "import:write:self", "backups:read:self"] },
  {
    id: "account",
    scopes: [
      "sessions:manage:self",
      "grants:manage:self",
      "oauth:approve:self",
      "tokens:manage:self",
    ],
  },
  {
    id: "admin",
    scopes: [
      "backups:write:all",
      "users:read:all",
      "invites:manage:all",
      "users:remove:all",
      "users:reset:all",
    ],
  },
];
