#!/usr/bin/env bun
// Wires coding agents to this checkout, for developing the scratchpad: what `pad agent` does (the
// code is the same, integrations/agents/setup/), but with the MCP server run from source and the skill a link,
// so both follow every change. It installs no `pad` and no service. Idempotent; safe to re-run.
//   bun run setup --agent codex [--agent opencode …]        each agent's wiring and sign-in
//   bun run setup --agent codex --scope notes:delete:self   widen that agent's sign-in (re-run without it to narrow)
//   bun run setup --uninstall --agent codex                 that agent's wiring only, and its sign-in
//   bun run setup --uninstall                               every agent's, and what earlier setups installed
import { existsSync, lstatSync, readFileSync, readlinkSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { AGENT_NAMES, type AgentName } from "@integrations/agents/setup/names";
import {
  addAgents,
  type Failed,
  removeAgents,
  scopesFor,
  type Source,
} from "@integrations/agents/setup/wiring";
import { $ } from "bun";

const REPO = resolve(import.meta.dir, "../..");
// Prefer the PATH entry (e.g. a mise shim) over execPath, which pins a version directory that upgrades remove.
const BUN = Bun.which("bun") ?? process.execPath;

const source: Source = {
  // Agents start it in the folder they work in, whose .env and bunfig.toml are not for this program.
  server: (agent) => ({
    command: BUN,
    args: [
      "--no-env-file",
      `--config=${join(REPO, "bunfig.toml")}`,
      join(REPO, "src/mcp.ts"),
      "--agent",
      agent,
    ],
  }),
  skill: { link: join(import.meta.dir, "skill") },
};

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
        scope: { type: "string", multiple: true, default: [] },
      },
    });
  } catch (e) {
    return fail(
      `${(e as Error).message}\nFlags: --agent <name> (repeatable), --scope <scope> (repeatable; see docs/agents.md for the list), --uninstall.`,
    );
  }
})();

const known = AGENT_NAMES.join(", ");
const isKnown = (name: string): name is AgentName =>
  (AGENT_NAMES as readonly string[]).includes(name);
const unknown = values.agent.find((name) => !isKnown(name));
if (unknown !== undefined) fail(`No agent named "${unknown}". Known: ${known}.`);
const names = values.agent.filter(isKnown);
if (!values.uninstall && names.length === 0)
  fail(`Name the agents to set up: bun run setup --agent <name> (repeatable). Known: ${known}.`);
const scopes = (() => {
  try {
    return scopesFor(values.scope);
  } catch (e) {
    return fail((e as Error).message);
  }
})();

const report = <A extends { name: string }>(
  results: readonly (A | Failed)[],
  line: (done: A) => string,
) => {
  for (const result of results)
    if ("error" in result) {
      console.error(`${result.name}: ${result.error}`);
      process.exitCode = 1;
    } else console.log(line(result));
};

/** Earlier setups also put a link to this checkout's `pad` on the PATH, and ran the local server. */
async function removeEarlier() {
  const pad = join(homedir(), ".local", "bin", "pad");
  const isOurs =
    lstatSync(pad, { throwIfNoEntry: false })?.isSymbolicLink() === true &&
    readlinkSync(pad) === join(REPO, "dist", "pad");
  if (isOurs) {
    rmSync(pad);
    console.log(`Removed the link ${pad}`);
  }
  const unit = join(
    process.env["XDG_CONFIG_HOME"] || join(homedir(), ".config"),
    "systemd",
    "user",
    "scratchpad.service",
  );
  // One written by hand may have the same name.
  if (
    existsSync(unit) &&
    readFileSync(unit, "utf8").includes("Description=Scratchpad API + PWA (local)")
  ) {
    await $`systemctl --user disable --now scratchpad.service`.quiet().nothrow();
    rmSync(unit);
    await $`systemctl --user daemon-reload`.quiet().nothrow();
    console.log(`Removed the service ${unit}`);
  }
}

if (values.uninstall) {
  const removed = await removeAgents(names.length > 0 ? names : AGENT_NAMES, source);
  report(removed, (r) => `${r.name}: ${r.removed ? "removed" : "wasn't set up"}`);
  if (names.length === 0) await removeEarlier();
  console.log("Your notes (the database) were kept.");
} else {
  const added = await addAgents(names, scopes, source, console.log);
  report(added, (r) => `${r.name}: set up, its sign-in in ${r.config}`);
  console.log("Restart the agents' sessions to pick up the MCP server and skill.");
}
