import { join } from "node:path";

import { type Adapter, movable, under } from "@integrations/agents/setup/adapter";
import { tomlIn, VARIABLES } from "@integrations/agents/setup/formats";

const folder = movable("CODEX_HOME", ".codex");

// https://developers.openai.com/codex/mcp, https://developers.openai.com/codex/skills and
// https://developers.openai.com/codex/config-reference
export const codex: Adapter = {
  name: "codex",
  writes: { author: "codex", caller: "codex-cli" },
  hasShellEnv: true,
  mcp: (ctx) =>
    tomlIn(join(folder(ctx), "config.toml"), ["mcp_servers", "scratchpad"], {
      command: ctx.server.command,
      args: [...ctx.server.args],
    }),
  edits: (ctx) => [
    tomlIn(join(folder(ctx), "config.toml"), VARIABLES, {
      PAD_AGENT: "codex",
    }),
  ],
  instructions: under(folder, "AGENTS.md"),
  skills: ({ home }) => join(home, ".agents", "skills"),
};
