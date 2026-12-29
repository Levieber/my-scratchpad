import { join } from "node:path";

import { type Adapter, under, type Where } from "@integrations/agents/setup/adapter";
import { inList, jsonAt, jsonEdit } from "@integrations/agents/setup/formats";

import { ALLOW, ASK } from "./antigravity-settings";

const folder: Where = ({ home }) => join(home, ".gemini");

// https://antigravity.google/docs/mcp/, https://antigravity.google/docs/skills/ and
// https://antigravity.google/docs/cli/reference/. On Windows its CLI matches a permission with the
// whole command only.
export const antigravity: Adapter = {
  name: "antigravity",
  writes: { author: "antigravity", caller: "antigravity" },
  hasShellEnv: false,
  mcp: (ctx) =>
    jsonAt(join(folder(ctx), "config", "mcp_config.json"), ["mcpServers", "scratchpad"], {
      command: ctx.server.command,
      args: [...ctx.server.args],
    }),
  // Read by its CLI; its app keeps its permissions in its own settings screen.
  edits: (ctx) =>
    (
      [
        ["allow", ALLOW],
        ["ask", ASK],
      ] as const
    ).map(([list, rules]) =>
      jsonEdit(
        join(folder(ctx), "antigravity-cli", "settings.json"),
        inList(["permissions", list], rules),
      ),
    ),
  instructions: under(folder, "GEMINI.md"),
  // Shared by its CLI and its app; ~/.gemini/skills is read by the CLI only.
  skills: under(folder, "config", "skills"),
};
