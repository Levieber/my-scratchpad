// What an agent may do without asking, the same for each agent that has an allowlist: read, and
// save notes. Deletes, sharing and changing a view are left out, so the agent asks first.
import * as Tool from "effect/ai/Tool";
import * as Context from "effect/Context";

import { Notes } from "@/mcp/tools";

/** The tools that save a note, which its history can undo. */
const SAVES = new Set([
  "scratchpad_create",
  "scratchpad_append",
  "scratchpad_update",
  "scratchpad_replace",
]);

/** The MCP tools, by name: those that say they only read, and those that save a note. */
export const TOOLS = Object.values(Notes.tools)
  .filter((tool) => Context.get(tool.annotations, Tool.Readonly) || SAVES.has(tool.name))
  .map((tool) => tool.name);

/** The `pad` commands that only read: those that take arguments, and those that take none. */
export const READS = [
  "ls",
  "show",
  "links",
  "history",
  "diff",
  "totals",
  "components",
  "docs",
  "try",
];
export const LISTS = [
  "tags",
  "properties",
  "spaces",
  "templates",
  "pins",
  "shares",
  "trash",
  "status",
  "files",
];
