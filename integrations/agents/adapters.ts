// The coding agents `bun run setup --agent <name>` knows: where each keeps its MCP servers, skills,
// global instructions and shell environment, as its own documentation says (docs/agents.md links
// each source). Supporting another agent is another entry here; the formats are formats.ts's.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ALLOW, ASK } from "./antigravity-settings";
import { ALLOW_OP } from "./claude-settings";
import { type Edit, inList, jsonAt, jsonEdit, markdownBlock, retiredAt, tomlIn } from "./formats";

/** How the agent starts the stdio server: `bun src/mcp.ts`. */
export type Server = { command: string; args: readonly string[] };

export type Context = {
  home: string;
  env: Record<string, string | undefined>;
  server: Server;
  /** The skill folder the agent's `scratchpad` links to. */
  skill: string;
  /** The instructions block, markers included. */
  instructions: string;
  /** Runs a command such as `claude mcp add`; `mayFail` for a removal that finds nothing. */
  run: (argv: string[], options?: { mayFail?: boolean }) => void;
};

type Where = (at: Pick<Context, "home" | "env">) => string;

export type Adapter = {
  name: string;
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
  /**
   * What it puts in its files: the MCP server `scratchpad` (which its arguments tell whose sign-in
   * to use), the instructions block, PAD_AGENT for its shell where it has a setting for that, and
   * its allowlist where it has one (elsewhere it asks before each tool).
   */
  edits: (ctx: Context) => Edit[];
  /** An agent that adds MCP servers with its own command rather than a file we edit. */
  mcpCommand?: { add: (server: Server) => string[]; remove: string[] };
  /** The folder `scratchpad/` (a link to integrations/agents/skill) goes in. */
  skills: Where;
  /** What earlier installs left that is no longer wanted. */
  retired?: Where[];
};

const claude: Where = ({ home, env }) => env["CLAUDE_CONFIG_DIR"] ?? join(home, ".claude");
const codex: Where = ({ home, env }) => env["CODEX_HOME"] ?? join(home, ".codex");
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
      markdownBlock(join(claude(ctx), "CLAUDE.md"), ctx.instructions),
    ],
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
      // The review skill and the edits its hook kept, from when the installer added hooks.
      under(claude, "skills", "pad-review"),
      ({ home, env }) => join(env["XDG_CACHE_HOME"] ?? join(home, ".cache"), "scratchpad", "edits"),
    ],
  },
  {
    name: "codex",
    writes: { author: "codex", caller: "codex-cli" },
    hasShellEnv: true,
    edits: (ctx) => [
      tomlIn(join(codex(ctx), "config.toml"), ["mcp_servers", "scratchpad"], {
        command: ctx.server.command,
        args: [...ctx.server.args],
      }),
      tomlIn(join(codex(ctx), "config.toml"), ["shell_environment_policy", "set"], {
        PAD_AGENT: "codex",
      }),
      markdownBlock(join(codex(ctx), "AGENTS.md"), ctx.instructions),
    ],
    skills: ({ home }) => join(home, ".agents", "skills"),
  },
  {
    name: "opencode",
    writes: { author: "opencode", caller: "opencode" },
    hasShellEnv: false,
    edits: (ctx) => [
      jsonAt(join(opencode(ctx), "opencode.json"), ["mcp", "servers", "scratchpad"], {
        type: "local",
        command: [ctx.server.command, ...ctx.server.args],
      }),
      markdownBlock(join(opencode(ctx), "AGENTS.md"), ctx.instructions),
    ],
    skills: under(opencode, "skills"),
  },
  {
    name: "antigravity",
    writes: { author: "antigravity", caller: "antigravity" },
    hasShellEnv: false,
    edits: (ctx) => [
      jsonAt(join(antigravity(ctx), "config", "mcp_config.json"), ["mcpServers", "scratchpad"], {
        command: ctx.server.command,
        args: [...ctx.server.args],
      }),
      // Read by its CLI; its app keeps its permissions in its own settings screen.
      ...(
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
      markdownBlock(join(antigravity(ctx), "GEMINI.md"), ctx.instructions),
    ],
    // Shared by its CLI and its app; ~/.gemini/skills is read by the CLI only.
    skills: under(antigravity, "config", "skills"),
  },
];

/**
 * The instructions block, the same for every agent: several may read one file (their own linked to
 * a shared one), where a block written for the last one set up would have the others act as it.
 */
export const instructionsIn = (repo: string) =>
  readFileSync(join(import.meta.dir, "instructions.md"), "utf8")
    .replaceAll("<repo>", repo)
    .replaceAll(
      "<agents>",
      ADAPTERS.filter((a) => !a.hasShellEnv)
        .map((a) => `\`${a.name}\``)
        .join(", "),
    );

export const adapterNamed = (name: string) => ADAPTERS.find((a) => a.name === name);
