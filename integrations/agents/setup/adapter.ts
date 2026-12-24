// What the setup needs to know of a coding agent (integrations/agents/adapters/ has one file each):
// where it keeps its MCP servers, skills, global instructions and shell environment.
import { join } from "node:path";

import type { Edit, Entry } from "./formats";
import type { AgentName } from "./names";

/** How the agent starts the stdio server: `pad mcp`, or `bun src/mcp.ts` from a checkout. */
export type Server = { command: string; args: readonly string[] };

/** What the agent's `scratchpad` skill is: a link to a checkout's folder, or a file with this text. */
export type Skill = { link: string } | { text: string };

export type Context = {
  home: string;
  env: Record<string, string | undefined>;
  server: Server;
  skill: Skill;
  /** The instructions block, markers included. */
  instructions: string;
  /** Runs a command such as `claude mcp add`; `mayFail` for a removal that finds nothing. */
  run: (argv: string[], options?: { mayFail?: boolean }) => void;
};

export type Where = (at: Pick<Context, "home" | "env">) => string;

export type Adapter = {
  name: AgentName;
  /**
   * What its sign-in asks to write as, and the program it is: one author may have several programs
   * (a coding agent and the same maker's chat app), told apart by the caller.
   */
  writes: { author: string; caller: string };
  /**
   * Whether its shell can be given PAD_AGENT, which makes `pad` there use the agent's own sign-in;
   * elsewhere the instructions name it as one that runs `pad --agent <name>`.
   */
  hasShellEnv: boolean;
  /** Its MCP server `scratchpad`, whose arguments tell whose sign-in to use. */
  mcp: (ctx: Context) => Entry;
  /** An agent that adds MCP servers with its own command: the file `mcp` is in is only read. */
  mcpCommand?: { add: (server: Server) => string[]; remove: string[] };
  /** The file its global instructions are in. */
  instructions: Where;
  /**
   * What else it puts in its files: PAD_AGENT for its shell where it has a setting for that, and
   * its allowlist where it has one (elsewhere it asks before each tool).
   */
  edits?: (ctx: Context) => Edit[];
  /** The folder its skill `scratchpad/` goes in. */
  skills: Where;
  /** What earlier installs left that is no longer wanted. */
  retired?: Where[];
};

/** The variables that move an agent's files out of the home, which `bun run pad` must not pass on. */
export const HOME_VARIABLES = ["CLAUDE_CONFIG_DIR", "CODEX_HOME"] as const;
export const movable =
  (variable: (typeof HOME_VARIABLES)[number], folder: string): Where =>
  ({ home, env }) =>
    env[variable] || join(home, folder);

export const under =
  (dir: Where, ...parts: string[]): Where =>
  (at) =>
    join(dir(at), ...parts);
