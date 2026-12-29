import { join } from "node:path";

import { type Adapter, under, type Where } from "@integrations/agents/setup/adapter";
import { jsonAt } from "@integrations/agents/setup/formats";

const folder: Where = ({ home }) => join(home, ".config", "opencode");

// https://opencode.ai/docs/mcp-servers, https://opencode.ai/docs/skills and
// https://opencode.ai/docs/config. It also reads ~/.claude/skills, so with Claude Code set up too it
// finds the skill twice.
export const opencode: Adapter = {
  name: "opencode",
  writes: { author: "opencode", caller: "opencode" },
  hasShellEnv: false,
  mcp: (ctx) =>
    jsonAt(join(folder(ctx), "opencode.json"), ["mcp", "servers", "scratchpad"], {
      type: "local",
      command: [ctx.server.command, ...ctx.server.args],
    }),
  instructions: under(folder, "AGENTS.md"),
  skills: under(folder, "skills"),
};
