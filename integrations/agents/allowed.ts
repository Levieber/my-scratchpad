// What an agent may do without asking, the same for each agent that has an allowlist: read, and
// save notes. Deletes, sharing and changing a view are left out, so the agent asks first.

/** The MCP tools, by name. */
export const TOOLS = [
  "search",
  "get",
  "links",
  "create",
  "append",
  "update",
  "replace",
  "history",
  "revision",
  "diff",
  "tags",
  "pins",
  "views",
  "share_preview",
  "shares",
  "trash",
].map((t) => `scratchpad_${t}`);

/** The `pad` commands that only read: those that take arguments, and those that take none. */
export const READS = ["ls", "show", "links", "history", "diff"];
export const LISTS = ["tags", "pins", "shares", "trash", "status"];
