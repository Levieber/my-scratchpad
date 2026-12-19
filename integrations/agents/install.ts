#!/usr/bin/env bun
// Wire the scratchpad into coding agents (user scope). Idempotent; safe to re-run.
//   bun run setup --agent codex [--agent opencode …]   pad, the local service, and each agent's wiring
//   bun run setup --agent codex --no-service           without the local systemd server (Railway-only)
//   bun run setup --agent codex --scope notes:delete:self   widen that agent's sign-in (re-run without it to narrow)
//   bun run setup --uninstall --agent codex            that agent's wiring only, and its sign-in
//   bun run setup --uninstall                          everything this script added
// The few keys it owns (an MCP entry named scratchpad, Claude Code's env.PAD_AGENT) replace a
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
import * as Effect from "effect/Effect";

import { agentFile, ClientConfig } from "@/config/client";
import { openCommand } from "@/shared/platform";

import { ADAPTERS, type Adapter, adapterNamed, type Context } from "./adapters";
import { installAgent, uninstallAgent } from "./engine";
import { Refused } from "./formats";
import { dropGrant, ensureGrant, realWays, scopesFor } from "./grant";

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
        scope: { type: "string", multiple: true, default: [] },
      },
    });
  } catch (e) {
    return fail(
      `${(e as Error).message}\nFlags: --agent <name> (repeatable), --scope <scope> (repeatable; see docs/agents.md for the list), --uninstall, --no-service.`,
    );
  }
})();
const names = values.agent;
const noService = values["no-service"];
const unknown = names.find((n) => !adapterNamed(n));
if (unknown !== undefined) fail(`No agent named "${unknown}". Known: ${known}.`);
if (!values.uninstall && names.length === 0)
  fail(`Name the agents to set up: bun run setup --agent <name> (repeatable). Known: ${known}.`);
const scopes = (() => {
  try {
    return scopesFor(values.scope);
  } catch (e) {
    return fail((e as Error).message);
  }
})();
const agents = names.length ? names.map((n) => adapterNamed(n)!) : ADAPTERS;

const step = (msg: string) => console.log(`\x1b[1m→ ${msg}\x1b[0m`);

// Each agent's entry names its own sign-in file; the secret is in that file, not in the entry.
const contextFor = (agent: Adapter): Context => ({
  home: HOME,
  env: process.env,
  server: { command: BUN, args: [join(REPO, "src/mcp.ts"), "--agent", agent.name] },
  skill: join(import.meta.dir, "skill"),
  instructions: readFileSync(join(import.meta.dir, "instructions.md"), "utf8")
    .replaceAll("<repo>", REPO)
    .replaceAll("<pad>", agent.hasShellEnv ? "pad" : `pad --agent ${agent.name}`),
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
});

// One agent refusing (a file it can't safely edit) doesn't stop the others.
const eachAgent = async (verb: string, fn: (a: Adapter) => void | Promise<void>) => {
  let failed = false;
  for (const agent of agents) {
    step(`${verb} ${agent.name}`);
    try {
      await fn(agent);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      console.error(`  ${e.message}`);
      failed = true;
    }
  }
  return failed;
};

// The server `pad login` points at (or PAD_URL), even in the shell of an agent with a sign-in of its
// own, and the file the agent's goes in.
const place = (agent: Adapter) =>
  Effect.runPromise(
    Effect.gen(function* () {
      return { path: yield* agentFile(agent.name), url: (yield* ClientConfig).url };
    }).pipe(Effect.provide(ClientConfig.operator)),
  );

const showAddress = (address: string) => {
  console.log(`  Approve the agent in your browser. If it doesn't open, visit:\n  ${address}`);
  try {
    Bun.spawn(openCommand(process.platform, address), {
      stdout: "ignore",
      stderr: "ignore",
    }).unref();
  } catch {
    // The address above is how to go on.
  }
};

const ways = realWays(showAddress);

const serverUp = async (url: string) => {
  for (let i = 0; i < 20; i++) {
    try {
      if ((await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1000) })).ok) return;
    } catch {
      // Not listening yet.
    }
    await Bun.sleep(500);
  }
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

  const { url: server } = await place(agents[0]!);
  // The service was just restarted: the approval needs it listening.
  if (!noService) await serverUp(server);
  const failed = await eachAgent("wiring", async (agent) => {
    // Approved first: an agent whose sign-in was refused is not wired to a file that isn't there.
    const { path, url } = await place(agent);
    const hadOne = existsSync(path);
    const { name, writes } = agent;
    const how = await ensureGrant({ name, path, url, scopes, writes }, ways).catch((e: unknown) => {
      // A denied or unreachable approval is this agent's failure, not the other agents'.
      throw new Refused(`no sign-in made: ${e instanceof Error ? e.message : String(e)}`);
    });
    console.log(
      how === "kept"
        ? `  sign-in kept (${path})`
        : how === "open"
          ? `  the server asks for no token (${path})`
          : `  signed in with ${scopes.length} scopes (${path})`,
    );
    try {
      installAgent(agent, contextFor(agent));
    } catch (e) {
      // A grant made for wiring that then refused would be left with nothing using it, unless
      // the agent was already wired to a file of its own: that one is what it still names.
      if (how === "granted" && !hadOne) await dropGrant(path, ways);
      throw e;
    }
  });

  step("check");
  if (!noService) await Bun.sleep(800);
  await $`${PAD_LINK} status`.env({ ...process.env, PAD_AGENT: "" }).nothrow();
  console.log("\nDone. Restart the agents' sessions to pick up the MCP server and skill.");
  if (failed) process.exit(1);
}

async function uninstall() {
  const failed = await eachAgent("removing", async (agent) => {
    uninstallAgent(agent, contextFor(agent));
    await dropGrant((await place(agent)).path, ways);
  });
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
