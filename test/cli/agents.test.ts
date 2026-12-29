import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { ADAPTERS, adapterNamed } from "@integrations/agents/adapters/all";
import type { Adapter, Context } from "@integrations/agents/setup/adapter";
import {
  filesOf,
  installAgent,
  markedSkill,
  skillOf,
  uninstallAgent,
  wiringOf,
} from "@integrations/agents/setup/engine";
import { AGENT_NAMES } from "@integrations/agents/setup/names";
import { builtInSkill, instructionsFor } from "@integrations/agents/setup/wiring";
import { snapshot } from "@test/cli/support";
import { ROOT } from "@test/support";

import { readToml } from "@/shared/domain/toml";

// Each adapter, installed into a temporary HOME and removed again: the files it edits keep what the
// person wrote, a second install changes nothing, and an uninstall leaves them as they were.
let home: string;
let calls: string[][];

const SERVER = { command: "/usr/bin/bun", args: ["/repo/src/mcp.ts"] };
const URL = "https://pad.example";
const SKILL = join(ROOT, "integrations", "agents", "skill");

const context = (env: Record<string, string> = {}): Context => ({
  home,
  env,
  server: SERVER,
  skill: { link: SKILL },
  instructions:
    "<!-- scratchpad:start -->\n\n## Scratchpad\n\nUse it.\n\n<!-- scratchpad:end -->\n",
  run: (argv) => void calls.push(argv),
});

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "pad-agents-"));
  calls = [];
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

// What a person might already have, in each format, unusually formatted on purpose.
const SEEDS = {
  json: '{\n    "theme": "dark",\n    "nested": { "keep": [1, 2] }\n}',
  toml: 'model = "o3"\n\n[profiles.fast]\nmodel = "o4-mini"\n',
  markdown: "# My rules\n\nBe brief.",
} as const;

const seed = (adapter: Adapter) => {
  for (const { path, format } of filesOf(adapter, context())) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, SEEDS[format.name]);
  }
};

const read = (path: string) => readFileSync(path, "utf8");

test("the agents it names are those it can set up, in the same order", () => {
  expect(ADAPTERS.map((a) => a.name)).toEqual([...AGENT_NAMES]);
});

test("agents whose instructions are one linked file each read how to run pad as themselves", () => {
  const shared = join(home, "shared.md");
  writeFileSync(shared, SEEDS.markdown);
  const at = { ...context(), instructions: instructionsFor(URL) };
  const agents = ["claude-code", "antigravity"].map((name) => adapterNamed(name)!);
  const files = agents.flatMap((a) => filesOf(a, at)).filter((f) => f.format.name === "markdown");
  for (const { path } of files) {
    mkdirSync(dirname(path), { recursive: true });
    symlinkSync(shared, path);
  }
  for (const agent of agents) installAgent(agent, at);
  const once = read(shared);
  expect(once.split("scratchpad:start").length).toBe(2);
  // Told to whoever reads it, by name only where the shell can't say who it is.
  expect(once).toContain("where your shell has no `PAD_AGENT`, add `--agent <name>`");
  expect(once).toContain("(`opencode`, `antigravity`)");
  expect(once).not.toMatch(/pad --agent (antigravity|claude-code)|<url>|<agents>/);
  expect(once).toContain(`; at ${URL})`);
  for (const agent of agents.toReversed()) installAgent(agent, at);
  expect(read(shared)).toBe(once);
  for (const { path } of files) expect(lstatSync(path).isSymbolicLink()).toBe(true);
});

describe.each(ADAPTERS.map((a) => [a.name, a] as const))("%s", (_name, adapter) => {
  for (const seeded of [true, false]) {
    test(`installs, re-runs unchanged, and uninstalls to the bytes it found (${seeded ? "files there" : "no files"})`, () => {
      if (seeded) seed(adapter);
      const before = snapshot(home);

      installAgent(adapter, context());
      const installed = snapshot(home);
      expect(installed).not.toEqual(before);
      expect(lstatSync(skillOf(adapter, context())).isSymbolicLink()).toBe(true);
      for (const {
        path,
        format: { name: format },
      } of filesOf(adapter, context())) {
        if (format === "markdown") expect(read(path)).toContain("## Scratchpad");
        if (seeded && format === "markdown") expect(read(path)).toStartWith(SEEDS.markdown);
        if (seeded && format === "json") expect(read(path)).toContain("dark");
        if (seeded && format === "toml") expect(read(path)).toContain("[profiles.fast]");
      }

      const commands = calls.length;
      installAgent(adapter, context());
      expect(snapshot(home)).toEqual(installed);
      expect(calls.length - commands).toBe(commands);

      uninstallAgent(adapter, context());
      const after = snapshot(home);
      for (const [path, bytes] of before) expect([path, after.get(path)]).toEqual([path, bytes]);
      for (const path of after.keys())
        if (!before.has(path)) expect(path).toEndWith(".bak-scratchpad");
    });
  }
});

describe("what each adapter writes", () => {
  const install = (name: string, env: Record<string, string> = {}) => {
    const adapter = adapterNamed(name);
    if (!adapter) throw new Error(`no adapter ${name}`);
    installAgent(adapter, context(env));
    return adapter;
  };

  test("claude-code: `claude mcp add` at user scope, its permissions, and PAD_AGENT for `pad`", () => {
    install("claude-code");
    expect(calls).toContainEqual([
      "claude",
      "mcp",
      "add",
      "--scope",
      "user",
      "scratchpad",
      "--",
      SERVER.command,
      ...SERVER.args,
    ]);
    const settings = JSON.parse(read(join(home, ".claude", "settings.json")));
    expect(settings.env).toEqual({ PAD_AGENT: "claude-code" });
    expect(settings.permissions.allow).toContain("mcp__scratchpad__scratchpad_search");
    expect(settings.permissions.allow).toContain("mcp__scratchpad__scratchpad_links");
    expect(settings.permissions.allow).toContain("Bash(pad links:*)");
    expect(settings.permissions.allow).not.toContain("mcp__scratchpad__scratchpad_delete");
    expect(read(join(home, ".claude", "CLAUDE.md"))).toContain("## Scratchpad");
    expect(readlinkSync(join(home, ".claude", "skills", "scratchpad"))).toBe(SKILL);
  });

  test("claude-code: the PAD_AUTHOR an earlier install set goes; one of the person's stays", () => {
    const path = join(home, ".claude", "settings.json");
    const envAfter = (author: string) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify({ env: { PAD_AUTHOR: author } }));
      install("claude-code");
      return JSON.parse(read(path)).env;
    };
    expect(envAfter("claude-code")).toEqual({ PAD_AGENT: "claude-code" });
    expect(envAfter("me")).toEqual({ PAD_AUTHOR: "me", PAD_AGENT: "claude-code" });
  });

  test("claude-code follows CLAUDE_CONFIG_DIR", () => {
    install("claude-code", { CLAUDE_CONFIG_DIR: join(home, "elsewhere") });
    expect(existsSync(join(home, "elsewhere", "settings.json"))).toBe(true);
    expect(existsSync(join(home, ".claude"))).toBe(false);
  });

  test("codex: a TOML table for the server, PAD_AGENT for its shell, AGENTS.md, ~/.agents/skills", () => {
    install("codex");
    const config = readToml(read(join(home, ".codex", "config.toml"))) as {
      mcp_servers: { scratchpad: unknown };
      shell_environment_policy: { set: Record<string, string> };
    };
    expect(config.mcp_servers.scratchpad).toEqual(SERVER);
    expect(config.shell_environment_policy.set).toEqual({ PAD_AGENT: "codex" });
    expect(read(join(home, ".codex", "AGENTS.md"))).toContain("## Scratchpad");
    expect(readlinkSync(join(home, ".agents", "skills", "scratchpad"))).toBe(SKILL);
  });

  test("codex adds PAD_AGENT to a [shell_environment_policy.set] table that is already there", () => {
    const path = join(home, ".codex", "config.toml");
    mkdirSync(dirname(path), { recursive: true });
    const mine = '[shell_environment_policy.set]\nEDITOR = "vim"\n\n[profiles.fast]\nmodel = "x"\n';
    writeFileSync(path, mine);
    const adapter = install("codex");
    const config = readToml(read(path)) as {
      shell_environment_policy: { set: Record<string, string> };
    };
    expect(config.shell_environment_policy.set).toEqual({ EDITOR: "vim", PAD_AGENT: "codex" });
    uninstallAgent(adapter, context());
    expect(read(path)).toBe(mine);
  });

  test("codex follows CODEX_HOME", () => {
    install("codex", { CODEX_HOME: join(home, "codex-home") });
    expect(existsSync(join(home, "codex-home", "config.toml"))).toBe(true);
  });

  test("opencode: a local server under mcp.servers, and no PAD_AGENT (it has no setting for it)", () => {
    install("opencode");
    const config = JSON.parse(read(join(home, ".config", "opencode", "opencode.json")));
    expect(config.mcp.servers.scratchpad).toEqual({
      type: "local",
      command: [SERVER.command, ...SERVER.args],
    });
    expect(read(join(home, ".config", "opencode", "AGENTS.md"))).toContain("## Scratchpad");
    expect(readlinkSync(join(home, ".config", "opencode", "skills", "scratchpad"))).toBe(SKILL);
  });

  test("antigravity: mcp_config.json, GEMINI.md and the skills folder its CLI and app share", () => {
    install("antigravity");
    const config = JSON.parse(read(join(home, ".gemini", "config", "mcp_config.json")));
    expect(config.mcpServers.scratchpad).toEqual(SERVER);
    expect(read(join(home, ".gemini", "GEMINI.md"))).toContain("## Scratchpad");
    expect(readlinkSync(join(home, ".gemini", "config", "skills", "scratchpad"))).toBe(SKILL);
  });

  const agySettings = () => join(home, ".gemini", "antigravity-cli", "settings.json");
  const writeAgySettings = (settings: unknown) => {
    mkdirSync(dirname(agySettings()), { recursive: true });
    writeFileSync(agySettings(), JSON.stringify(settings, null, 2));
  };

  test("antigravity may read and save without asking, with --agent or not, and asks to purge", () => {
    install("antigravity");
    const { allow, ask } = JSON.parse(read(agySettings())).permissions;
    expect(allow).toContain("mcp(scratchpad/scratchpad_search)");
    expect(allow).toContain("mcp(scratchpad/scratchpad_append)");
    expect(allow).toContain("command(pad --agent antigravity ls)");
    expect(allow).toContain("command(pad ls)");
    for (const rule of allow) expect(rule).not.toMatch(/delete|purge|unshare|_share\)|\*/);
    // A rule matches every command that starts with its words, so `pad trash` would purge too.
    expect(ask).toContain("command(pad --agent antigravity trash purge)");
    expect(ask).toContain("command(pad trash purge)");
    expect(ask).toContain("command(regex:pad trash .*)");
    expect(ask).toContain("command(pad --agent antigravity api)");
    expect(ask).toContain("command(pad api)");
  });

  test("antigravity keeps the person's rules and their order, adding only what is missing", () => {
    const permissions = {
      allow: ["command(gh)", "command(pad ls)", "read_file(/opt)"],
      ask: ["command(rm)"],
      deny: ["command(sudo)"],
    };
    writeAgySettings({ model: "x", permissions });
    const adapter = install("antigravity");
    const installed = JSON.parse(read(agySettings())).permissions;
    expect(installed.allow.slice(0, 3)).toEqual(permissions.allow);
    expect(new Set(installed.allow).size).toBe(installed.allow.length);
    expect(installed.ask[0]).toBe("command(rm)");
    expect(installed.deny).toEqual(permissions.deny);
    uninstallAgent(adapter, context());
    expect(JSON.parse(read(agySettings()))).toEqual({
      model: "x",
      permissions: { ...permissions, allow: ["command(gh)", "read_file(/opt)"] },
    });
  });

  test("antigravity permissions in a shape it doesn't know are left alone", () => {
    writeAgySettings({ permissions: { allow: "everything" } });
    const before = read(agySettings());
    expect(() => install("antigravity")).toThrow(/isn't a list/);
    expect(read(agySettings())).toBe(before);
  });

  test("no MCP entry sets PAD_AUTHOR: whose sign-in it is says who it writes as", () => {
    for (const adapter of ADAPTERS) installAgent(adapter, context());
    const entries = [
      JSON.parse(read(join(home, ".config", "opencode", "opencode.json"))).mcp.servers.scratchpad,
      JSON.parse(read(join(home, ".gemini", "config", "mcp_config.json"))).mcpServers.scratchpad,
      (readToml(read(join(home, ".codex", "config.toml"))) as Record<string, any>)["mcp_servers"]
        .scratchpad,
    ];
    for (const entry of entries) expect(JSON.stringify(entry)).not.toContain("PAD_AUTHOR");
    for (const argv of calls) expect(argv.join(" ")).not.toContain("PAD_AUTHOR");
  });

  test("uninstalling one agent leaves the others wired", () => {
    const codex = install("codex");
    install("opencode");
    uninstallAgent(codex, context());
    expect(existsSync(join(home, ".codex", "config.toml"))).toBe(false);
    expect(existsSync(join(home, ".config", "opencode", "opencode.json"))).toBe(true);
    expect(
      lstatSync(join(home, ".config", "opencode", "skills", "scratchpad")).isSymbolicLink(),
    ).toBe(true);
  });

  test("a file it can't read safely is left alone, with a message saying what to do", () => {
    const path = join(home, ".config", "opencode", "opencode.json");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '{\n  // mine\n  "theme": "dark"\n}\n');
    expect(() => install("opencode")).toThrow(/by hand/);
    expect(read(path)).toBe('{\n  // mine\n  "theme": "dark"\n}\n');
  });

  test("uninstalling an agent that was never set up leaves a file it can't read alone", () => {
    const path = join(home, ".gemini", "config", "mcp_config.json");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "{ // mine\n}\n");
    uninstallAgent(adapterNamed("antigravity")!, context());
    expect(read(path)).toBe("{ // mine\n}\n");
  });

  test("a TOML line of the person's that only mentions the marker is theirs", () => {
    const path = join(home, ".codex", "config.toml");
    mkdirSync(dirname(path), { recursive: true });
    const mine = 'notify = ["say", "done"] # scratchpad and others\n';
    writeFileSync(path, mine);
    const adapter = install("codex");
    expect(read(path)).toStartWith(mine);
    uninstallAgent(adapter, context());
    expect(read(path)).toBe(mine);
  });

  test("an install from before each agent had its own sign-in is rewired to it, not refused", () => {
    const adapter = adapterNamed("codex")!;
    installAgent(adapter, context());
    installAgent(adapter, {
      ...context(),
      server: { ...SERVER, args: [...SERVER.args, "--agent", "codex"] },
    });
    const config = read(join(home, ".codex", "config.toml"));
    expect(config).toContain('args = ["/repo/src/mcp.ts", "--agent", "codex"]');
    expect(config.match(/\[mcp_servers\.scratchpad\]/g)?.length).toBe(1);
  });

  test("a skill folder of the person's own is never replaced", () => {
    const own = join(home, ".agents", "skills", "scratchpad");
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, "SKILL.md"), "mine");
    expect(() => install("codex")).toThrow(/scratchpad/);
    expect(read(join(own, "SKILL.md"))).toBe("mine");
  });
});

describe("the skill as a file", () => {
  const codex = adapterNamed("codex")!;
  const written = () => ({ ...context(), skill: builtInSkill });
  const folder = () => skillOf(codex, context());
  const file = () => join(folder(), "SKILL.md");

  test("keeps its front matter first, then says whose it is", () => {
    expect(builtInSkill.text).toMatch(
      /^---\nname: scratchpad\n[\s\S]*?\n---\n\n<!-- scratchpad:skill/,
    );
    expect(read(join(SKILL, "SKILL.md"))).not.toContain("scratchpad:skill");
  });

  test("replaces a checkout's link without following it, and a link replaces it back", () => {
    installAgent(codex, context());
    installAgent(codex, written());
    expect(lstatSync(folder()).isDirectory()).toBe(true);
    expect(read(file())).toBe(builtInSkill.text);
    expect(read(join(SKILL, "SKILL.md"))).not.toContain("scratchpad:skill");
    installAgent(codex, context());
    expect(readlinkSync(folder())).toBe(SKILL);
  });

  test("an older one of ours is refreshed", () => {
    mkdirSync(folder(), { recursive: true });
    writeFileSync(file(), markedSkill("---\nname: scratchpad\n---\nold\n"));
    expect(wiringOf(codex, written()).skill).toBe("differs");
    installAgent(codex, written());
    expect(wiringOf(codex, written()).skill).toBe("same");
  });

  test("one the person wrote is neither replaced nor removed", () => {
    mkdirSync(folder(), { recursive: true });
    writeFileSync(file(), "mine");
    expect(() => installAgent(codex, written())).toThrow(/isn't the scratchpad's/);
    uninstallAgent(codex, written());
    expect(read(file())).toBe("mine");
  });

  test("what the person keeps beside it stays, and no link takes the folder's place", () => {
    installAgent(codex, written());
    writeFileSync(join(folder(), "notes.md"), "mine");
    expect(() => installAgent(codex, context())).toThrow(/isn't the scratchpad's/);
    uninstallAgent(codex, written());
    expect(existsSync(file())).toBe(false);
    expect(read(join(folder(), "notes.md"))).toBe("mine");
    installAgent(codex, written());
    expect(read(file())).toBe(builtInSkill.text);
  });
});

describe.each(ADAPTERS.map((a) => [a.name, a] as const))("how %s's wiring stands", (_, adapter) => {
  // Its own command writes the entry of an agent that has one.
  const at = (): Context => ({
    ...context(),
    run: (argv) => {
      if (!argv.includes("add")) return;
      const server = { type: "stdio", command: SERVER.command, args: SERVER.args, env: {} };
      writeFileSync(
        join(home, ".claude.json"),
        JSON.stringify({ mcpServers: { scratchpad: server } }),
      );
    },
  });

  test("missing, then the same, then different once what we would write changes", () => {
    expect(wiringOf(adapter, at())).toEqual({
      mcp: "missing",
      skill: "missing",
      instructions: "missing",
    });
    installAgent(adapter, at());
    expect(wiringOf(adapter, at())).toEqual({ mcp: "same", skill: "same", instructions: "same" });
    const other = {
      ...at(),
      server: { command: "/opt/pad", args: ["mcp"] },
      skill: builtInSkill,
      instructions: "<!-- scratchpad:start -->\nother\n<!-- scratchpad:end -->\n",
    };
    expect(wiringOf(adapter, other)).toEqual({
      mcp: "differs",
      skill: "differs",
      instructions: "differs",
    });
  });

  test("a file it can't read is said to be so", () => {
    const { path } = adapter.mcp(at());
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "{ // mine\n");
    expect(wiringOf(adapter, at()).mcp).toBe("unreadable");
  });
});

test("codex: what it or the person keeps in our server's table isn't a difference", () => {
  const codex = adapterNamed("codex")!;
  installAgent(codex, context());
  const { path } = codex.mcp(context());
  writeFileSync(
    path,
    `${read(path)}\n[mcp_servers.scratchpad.tools.scratchpad_search]\napproval_mode = "approve"\n`,
  );
  expect(wiringOf(codex, context()).mcp).toBe("same");
  const moved = { ...context(), server: { ...SERVER, command: "/opt/pad" } };
  expect(wiringOf(codex, moved).mcp).toBe("differs");
});

test("codex: what Codex or the person adds between our markers is theirs", () => {
  const codex = adapterNamed("codex")!;
  const { path } = codex.mcp(context());
  mkdirSync(dirname(path), { recursive: true });
  // As `codex mcp add other` leaves the file, with a tool always allowed and a variable by hand.
  const others = {
    other: '[mcp_servers.other]\ncommand = "echo"\nargs = ["hi"]',
    allowed: '[mcp_servers.scratchpad.tools.scratchpad_search]\napproval_mode = "approve"',
  };
  writeFileSync(
    path,
    `model = "x"

# scratchpad:start
[mcp_servers.scratchpad]
command = "/old/pad"
args = ["mcp"]

${others.allowed}

# Mine
${others.other}

[shell_environment_policy.set]
PAD_AGENT = "codex"
PAD_AUTHOR = "codex"
EDITOR = "vim"
# scratchpad:end
`,
  );
  const parsed = () => readToml(read(path));
  const theirs = { command: "echo", args: ["hi"] };
  const approved = { tools: { scratchpad_search: { approval_mode: "approve" } } };
  for (const _ of ["once", "again"]) {
    installAgent(codex, context());
    expect(parsed()).toEqual({
      model: "x",
      mcp_servers: { scratchpad: { ...SERVER, ...approved }, other: theirs },
      shell_environment_policy: { set: { EDITOR: "vim", PAD_AGENT: "codex" } },
    });
  }
  expect(read(path)).toContain(`# Mine\n${others.other}`);
  uninstallAgent(codex, context());
  expect(parsed()).toEqual({
    model: "x",
    mcp_servers: { other: theirs },
    shell_environment_policy: { set: { EDITOR: "vim" } },
  });
});

test("an agent's own command isn't run again for an entry that is already as it should be", () => {
  const claude = adapterNamed("claude-code")!;
  writeFileSync(
    join(home, ".claude.json"),
    JSON.stringify({ mcpServers: { scratchpad: { type: "stdio", ...SERVER, env: {} } } }),
  );
  installAgent(claude, context());
  expect(calls).toEqual([]);
});
