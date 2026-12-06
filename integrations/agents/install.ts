#!/usr/bin/env bun
// Wire the scratchpad into coding agents (user scope). Idempotent; safe to re-run.
//   bun run setup --agent codex [--agent opencode …]   pad, the local service, and each agent's wiring
//   bun run setup --agent codex --no-service           without the local systemd server (Railway-only)
//   bun run setup --uninstall --agent codex            that agent's wiring only
//   bun run setup --uninstall                          everything this script added
// The few keys it owns (an MCP entry named scratchpad, Claude Code's env.PAD_AUTHOR) replace a
// value set by hand, and an uninstall deletes it: docs/agents.md, "When you already set it yourself".
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { $ } from "bun";

import { ADAPTERS, type Adapter, adapterNamed, type Context } from "./adapters";
import { installAgent, uninstallAgent } from "./engine";
import { Refused } from "./formats";

const REPO = resolve(import.meta.dir, "../..");
// Prefer the PATH entry (e.g. a mise shim) over execPath, which pins a version directory that upgrades remove.
const BUN = Bun.which("bun") ?? process.execPath;
const HOME = homedir();
const PAD_LINK = join(HOME, ".local", "bin", "pad");
// `bun run build:pad` writes it; the link follows every rebuild.
const PAD_BINARY = join(REPO, "dist", "pad");
const UNIT = join(
  process.env["XDG_CONFIG_HOME"] ?? join(HOME, ".config"),
  "systemd",
  "user",
  "scratchpad.service",
);

const known = ADAPTERS.map((a) => a.name).join(", ");
const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};
// Strict, so a mistyped flag is refused: `--uninstal --agent x` mustn't install.
const { values } = (() => {
  try {
    return parseArgs({
      options: {
        agent: { type: "string", multiple: true, default: [] },
        uninstall: { type: "boolean", default: false },
        "no-service": { type: "boolean", default: false },
      },
    });
  } catch (e) {
    return fail(
      `${(e as Error).message}\nFlags: --agent <name> (repeatable), --uninstall, --no-service.`,
    );
  }
})();
const names = values.agent;
const noService = values["no-service"];
const unknown = names.find((n) => !adapterNamed(n));
if (unknown !== undefined) fail(`No agent named "${unknown}". Known: ${known}.`);
if (!values.uninstall && names.length === 0)
  fail(`Name the agents to set up: bun run setup --agent <name> (repeatable). Known: ${known}.`);
const agents = names.length ? names.map((n) => adapterNamed(n)!) : ADAPTERS;

const step = (msg: string) => console.log(`\x1b[1m→ ${msg}\x1b[0m`);

const context: Context = {
  home: HOME,
  env: process.env,
  server: { command: BUN, args: [join(REPO, "src/mcp.ts")] },
  skill: join(import.meta.dir, "skill"),
  instructions: readFileSync(join(import.meta.dir, "instructions.md"), "utf8").replaceAll(
    "<repo>",
    REPO,
  ),
  run: (command, { mayFail = false } = {}) => {
    let ok = false;
    try {
      ok = Bun.spawnSync(command, {
        stdout: "ignore",
        stderr: mayFail ? "ignore" : "inherit",
      }).success;
    } catch {
      // Not installed: said below, unless a removal found nothing to remove.
    }
    if (!ok && !mayFail)
      throw new Refused(
        `\`${command.join(" ")}\` failed: run it yourself once ${command[0]} works`,
      );
  },
};

// One agent refusing (a file it can't safely edit) doesn't stop the others.
const eachAgent = (verb: string, fn: (a: Adapter) => void) => {
  let failed = false;
  for (const agent of agents) {
    step(`${verb} ${agent.name}`);
    try {
      fn(agent);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      console.error(`  ${e.message}`);
      failed = true;
    }
  }
  return failed;
};

async function install() {
  // Compiled with bytecode: `pad` starts in ~25 ms instead of ~100 ms from source.
  step(`pad CLI (compiled) -> ${PAD_LINK}`);
  await $`${BUN} run build:pad`.cwd(REPO);
  for (const f of ["src/cli.ts", "src/mcp.ts"]) chmodSync(join(REPO, f), 0o755);
  mkdirSync(dirname(PAD_LINK), { recursive: true });
  rmSync(PAD_LINK, { force: true });
  symlinkSync(PAD_BINARY, PAD_LINK);

  if (!noService) {
    step(`local server as systemd user service (${UNIT})`);
    mkdirSync(dirname(UNIT), { recursive: true });
    writeFileSync(
      UNIT,
      `[Unit]
Description=Scratchpad API + PWA (local)
After=network.target

[Service]
WorkingDirectory=${REPO}
Environment=NODE_ENV=production
Environment=PATH=${dirname(BUN)}:/usr/bin:/bin
ExecStart=/bin/sh ${join(REPO, "scripts/start.sh")} server
Restart=on-failure

[Install]
WantedBy=default.target
`,
    );
    await $`systemctl --user daemon-reload`;
    await $`systemctl --user enable scratchpad.service`.quiet();
    await $`systemctl --user restart scratchpad.service`;
  }

  const failed = eachAgent("wiring", (agent) => installAgent(agent, context));

  step("check");
  if (!noService) await Bun.sleep(800);
  await $`${PAD_LINK} status`.nothrow();
  console.log("\nDone. Restart the agents' sessions to pick up the MCP server and skill.");
  if (failed) process.exit(1);
}

async function uninstall() {
  const failed = eachAgent("removing", (agent) => uninstallAgent(agent, context));
  if (names.length === 0) {
    step("removing pad and the local service");
    if (existsSync(UNIT)) {
      await $`systemctl --user disable --now scratchpad.service`.quiet().nothrow();
      rmSync(UNIT);
      await $`systemctl --user daemon-reload`.nothrow();
    }
    rmSync(PAD_LINK, { force: true });
  }
  console.log("Removed. Your notes (the database) were kept.");
  if (failed) process.exit(1);
}

await (values.uninstall ? uninstall() : install());
