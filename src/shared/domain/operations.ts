// What the request log may say of who called: the scratchpad's own clients, and which of their
// commands or tools a request is part of. A closed list, since the log holds no text a person or an
// agent wrote: whatever isn't on it is logged as `unknown`. test/clients.test.ts holds it to the
// commands and tools there are.

/** The id one request's log lines share, on it and on its response. */
export const REQUEST_ID_HEADER = "x-request-id";

/** The header naming the `pad` command or MCP tool a request is made for, never its arguments. */
export const OPERATION_HEADER = "x-pad-operation";

/** `message` with the id of the request it is about, for a person to pass on. */
export const withRequestId = (message: string, id: string | null | undefined) =>
  id ? `${message} (request ${id})` : message;

/** The scratchpad's own clients. test/clients.test.ts has each show the id of a request that failed. */
export const CLIENTS = ["pwa", "pad", "mcp", "raycast"] as const;

const KNOWN_CLIENTS: ReadonlySet<string> = new Set(CLIENTS);

/** Every `pad` command, a subcommand after its group's name. */
export const PAD_OPERATIONS = [
  "add",
  "ls",
  "show",
  "links",
  "append",
  "replace",
  "edit",
  "set",
  "rm",
  "trash",
  "trash restore",
  "trash purge",
  "pin",
  "unpin",
  "pins",
  "share",
  "unshare",
  "shares",
  "history",
  "diff",
  "revert",
  "activity",
  "activity show",
  "activity review",
  "activity revert",
  "files",
  "files add",
  "files get",
  "files rm",
  "export",
  "import",
  "backups",
  "backups run",
  "tags",
  "properties",
  "totals",
  "components",
  "try",
  "docs",
  "docs search",
  "docs show",
  "form",
  "views",
  "views add",
  "views set",
  "views copy",
  "views rm",
  "views rename",
  "spaces",
  "templates",
  "recurring",
  "recurring run",
  "recurring now",
  "recurring skip",
  "onboarding",
  "onboarding status",
  "onboarding dismiss",
  "onboarding reopen",
  "onboarding starter",
  "status",
  "login",
  "logout",
  "token",
  "token list",
  "token create",
  "token revoke",
  "agent",
  "agent add",
  "agent remove",
  "agent list",
  "api",
  "mcp",
  "serve",
  "open",
  "update",
] as const;

export const MCP_OPERATIONS = [
  "scratchpad_search",
  "scratchpad_count",
  "scratchpad_totals",
  "scratchpad_get",
  "scratchpad_links",
  "scratchpad_files",
  "scratchpad_create",
  "scratchpad_append",
  "scratchpad_update",
  "scratchpad_replace",
  "scratchpad_history",
  "scratchpad_property_history",
  "scratchpad_revision",
  "scratchpad_restore_revision",
  "scratchpad_diff",
  "scratchpad_activity",
  "scratchpad_delete",
  "scratchpad_restore",
  "scratchpad_trash",
  "scratchpad_tags",
  "scratchpad_properties",
  "scratchpad_components",
  "scratchpad_docs",
  "scratchpad_try",
  "scratchpad_submit_form",
  "scratchpad_spaces",
  "scratchpad_templates",
  "scratchpad_recurring",
  "scratchpad_onboarding",
  "scratchpad_starter_notes",
  "scratchpad_pins",
  "scratchpad_pin",
  "scratchpad_unpin",
  "scratchpad_views",
  "scratchpad_save_view",
  "scratchpad_update_view",
  "scratchpad_duplicate_view",
  "scratchpad_delete_view",
  "scratchpad_restore_view",
  "scratchpad_share_preview",
  "scratchpad_share",
  "scratchpad_renew_share",
  "scratchpad_unshare",
  "scratchpad_shares",
] as const;

const OPERATIONS: ReadonlySet<string> = new Set([...PAD_OPERATIONS, ...MCP_OPERATIONS]);

const known = (names: ReadonlySet<string>, sent: string | undefined) =>
  sent !== undefined && names.has(sent) ? sent : "unknown";

/** The client a request says it is from, as the log may name it. */
export const loggedClient = (sent: string | undefined) => known(KNOWN_CLIENTS, sent);

/** The command or tool a request says it is for, as the log may name it; undefined for none. */
export const loggedOperation = (sent: string | undefined) =>
  sent === undefined ? undefined : known(OPERATIONS, sent);
