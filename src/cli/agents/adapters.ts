// The coding agents `pad agent add <name>` knows: where each keeps its MCP servers, skills, global
// instructions and shell environment, as its own documentation says (docs/agents.md links each
// source). Supporting another agent is another entry here, under a name in names.ts; the formats
// are formats.ts's.
import { join } from "node:path";

import { isObject } from "@/modules/views/domain/layouts";

import { ALLOW, ASK } from "./antigravity-settings";
import { ALLOW_OP } from "./claude-settings";
import {
  type Edit,
  type Entry,
  inList,
  jsonAt,
  jsonEdit,
  retiredAt,
  tomlIn,
  VARIABLES,
} from "./formats";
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

type Where = (at: Pick<Context, "home" | "env">) => string;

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
const movable =
  (variable: (typeof HOME_VARIABLES)[number], folder: string): Where =>
  ({ home, env }) =>
    env[variable] || join(home, folder);

const claude = movable("CLAUDE_CONFIG_DIR", ".claude");
const codex = movable("CODEX_HOME", ".codex");
const opencode: Where = ({ home }) => join(home, ".config", "opencode");
const antigravity: Where = ({ home }) => join(home, ".gemini");
const under =
  (dir: Where, ...parts: string[]): Where =>
  (at) =>
    join(dir(at), ...parts);

export const ADAPTERS: readonly Adapter[] = [
  {
    name: "claude-code",
    writes: { author: "claude", caller: "claude-code" },
    hasShellEnv: true,
    edits: (ctx) => [
      jsonEdit(join(claude(ctx), "settings.json"), retiredAt(["env", "PAD_AUTHOR"], "claude-code")),
      jsonAt(join(claude(ctx), "settings.json"), ["env", "PAD_AGENT"], "claude-code"),
      jsonEdit(join(claude(ctx), "settings.json"), ALLOW_OP),
    ],
    instructions: under(claude, "CLAUDE.md"),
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
    skills: under(claude, "skills"),
    retired: [
      // The review skill and the edits its hook kept, from when installs added hooks.
      under(claude, "skills", "pad-review"),
      ({ home, env }) => join(env["XDG_CACHE_HOME"] || join(home, ".cache"), "scratchpad", "edits"),
    ],
  },
  {
    name: "codex",
    writes: { author: "codex", caller: "codex-cli" },
    hasShellEnv: true,
    mcp: (ctx) =>
      tomlIn(join(codex(ctx), "config.toml"), ["mcp_servers", "scratchpad"], {
        command: ctx.server.command,
        args: [...ctx.server.args],
      }),
    edits: (ctx) => [
      tomlIn(join(codex(ctx), "config.toml"), VARIABLES, {
        PAD_AGENT: "codex",
      }),
    ],
    instructions: under(codex, "AGENTS.md"),
    skills: ({ home }) => join(home, ".agents", "skills"),
  },
  {
    name: "opencode",
    writes: { author: "opencode", caller: "opencode" },
    hasShellEnv: false,
    mcp: (ctx) =>
      jsonAt(join(opencode(ctx), "opencode.json"), ["mcp", "servers", "scratchpad"], {
        type: "local",
        command: [ctx.server.command, ...ctx.server.args],
      }),
    instructions: under(opencode, "AGENTS.md"),
    skills: under(opencode, "skills"),
  },
  {
    name: "antigravity",
    writes: { author: "antigravity", caller: "antigravity" },
    hasShellEnv: false,
    mcp: (ctx) =>
      jsonAt(join(antigravity(ctx), "config", "mcp_config.json"), ["mcpServers", "scratchpad"], {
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
          join(antigravity(ctx), "antigravity-cli", "settings.json"),
          inList(["permissions", list], rules),
        ),
      ),
    instructions: under(antigravity, "GEMINI.md"),
    // Shared by its CLI and its app; ~/.gemini/skills is read by the CLI only.
    skills: under(antigravity, "config", "skills"),
  },
];

export const adapterNamed = (name: string) => ADAPTERS.find((a) => a.name === name);
