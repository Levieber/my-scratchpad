import { join } from "node:path";

import { type Adapter, movable, under } from "@integrations/agents/setup/adapter";
import { jsonAt, jsonEdit, retiredAt } from "@integrations/agents/setup/formats";

import { isObject } from "@/modules/views/domain/layouts";

import { ALLOW_OP } from "./claude-settings";

const folder = movable("CLAUDE_CONFIG_DIR", ".claude");

// https://code.claude.com/docs/en/mcp, https://code.claude.com/docs/en/skills and
// https://code.claude.com/docs/en/settings
export const claudeCode: Adapter = {
  name: "claude-code",
  writes: { author: "claude", caller: "claude-code" },
  hasShellEnv: true,
  edits: (ctx) => [
    jsonEdit(join(folder(ctx), "settings.json"), retiredAt(["env", "PAD_AUTHOR"], "claude-code")),
    jsonAt(join(folder(ctx), "settings.json"), ["env", "PAD_AGENT"], "claude-code"),
    jsonEdit(join(folder(ctx), "settings.json"), ALLOW_OP),
  ],
  instructions: under(folder, "CLAUDE.md"),
  // Claude Code adds fields of its own to the entry.
  mcp: ({ home, env, server }) =>
    jsonAt(
      join(env["CLAUDE_CONFIG_DIR"] || home, ".claude.json"),
      ["mcpServers", "scratchpad"],
      server,
      (found) =>
        isObject(found) &&
        found["command"] === server.command &&
        Bun.deepEquals(found["args"], server.args) &&
        Object.keys(found["env"] ?? {}).length === 0,
    ),
  mcpCommand: {
    add: (s) => [
      "claude",
      "mcp",
      "add",
      "--scope",
      "user",
      "scratchpad",
      "--",
      s.command,
      ...s.args,
    ],
    remove: ["claude", "mcp", "remove", "--scope", "user", "scratchpad"],
  },
  skills: under(folder, "skills"),
  retired: [
    // The review skill and the edits its hook kept, from when installs added hooks.
    under(folder, "skills", "pad-review"),
    ({ home, env }) => join(env["XDG_CACHE_HOME"] || join(home, ".cache"), "scratchpad", "edits"),
  ],
};
