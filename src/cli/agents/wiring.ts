// Setting coding agents up, taking them away and saying how they stand: what `pad agent` and a
// checkout's `bun run setup` share. They differ only in their `Source`.
import { existsSync } from "node:fs";
import { homedir } from "node:os";

import instructions from "@integrations/agents/instructions.md" with { type: "text" };
import skill from "@integrations/agents/skill/SKILL.md" with { type: "text" };
import * as Effect from "effect/Effect";

import { agentFile, ClientConfig } from "@/config/client";
import { openCommand } from "@/shared/platform";

import { type Adapter, ADAPTERS, adapterNamed, type Context, type Server } from "./adapters";
import { hasOurSkill, installAgent, markedSkill, uninstallAgent, wiringOf } from "./engine";
import { Refused } from "./formats";
import { authorOf, dropGrant, ensureGrant, realWays } from "./grant";
import type { AgentName } from "./names";

/** How the MCP server an agent starts is run, and where its skill comes from. */
export type Source = { server: (agent: AgentName) => Server; skill: Context["skill"] };

/** Says how it goes, for the person to follow: never on stdout, which is the result's. */
type Say = (line: string) => void;

// A checkout made on Windows may have the texts with its line endings.
const lf = (text: string) => text.replaceAll("\r\n", "\n");

/** The skill as `pad` writes it, having no folder to link to. */
export const builtInSkill = { text: markedSkill(lf(skill)) };

/**
 * The instructions block, the same for every agent: several may read one file (their own linked to
 * a shared one), where a block written for the last one set up would have the others act as it.
 */
export const instructionsFor = (url: string) =>
  lf(instructions)
    .replaceAll("<url>", url)
    .replaceAll(
      "<agents>",
      ADAPTERS.filter((a) => !a.hasShellEnv)
        .map((a) => `\`${a.name}\``)
        .join(", "),
    );

const run: Context["run"] = (command, { mayFail = false } = {}) => {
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
    throw new Refused(`\`${command.join(" ")}\` failed: run it yourself once ${command[0]} works`);
};

// The server `pad login` points at (or PAD_URL), even in the shell of an agent with a sign-in of its
// own, and the file the agent's goes in.
const placeOf = ({ name }: Adapter) =>
  Effect.runPromise(
    Effect.gen(function* () {
      return { path: yield* agentFile(name), url: (yield* ClientConfig).url };
    }).pipe(Effect.provide(ClientConfig.operator)),
  );

const contextOf = ({ name }: Adapter, source: Source, url: string): Context => ({
  home: homedir(),
  env: process.env,
  server: source.server(name),
  skill: source.skill,
  instructions: instructionsFor(url),
  run,
});

const showAddress = (say: Say) => (address: string) => {
  say(`  Approve the agent in your browser. If it doesn't open, visit:\n  ${address}`);
  try {
    Bun.spawn(openCommand(process.platform, address), {
      stdout: "ignore",
      stderr: "ignore",
    }).unref();
  } catch {
    // The address above is how to go on.
  }
};

const adaptersOf = (names: readonly AgentName[]) =>
  [...new Set(names)].map((name) => adapterNamed(name)!);

export type Failed = { name: AgentName; error: string };

// One agent refusing (a file it can't safely edit) doesn't stop the others.
const each = async <A>(
  names: readonly AgentName[],
  act: (agent: Adapter) => Promise<A>,
): Promise<(A | Failed)[]> => {
  const results: (A | Failed)[] = [];
  for (const agent of adaptersOf(names))
    try {
      results.push(await act(agent));
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      results.push({ name: agent.name, error: e.message });
    }
  return results;
};

/** Signs each agent in, where it isn't already as asked, and writes its wiring. */
export const addAgents = (
  names: readonly AgentName[],
  scopes: readonly string[],
  source: Source,
  say: Say,
) => {
  const ways = realWays(showAddress(say));
  return each(names, async (agent) => {
    const { name, writes } = agent;
    say(`Setting up ${name}`);
    // Approved first: an agent whose sign-in was refused is not wired to a file that isn't there.
    const { path, url } = await placeOf(agent);
    const hadOne = existsSync(path);
    const signIn = await ensureGrant({ name, path, url, scopes, writes }, ways).catch(
      (e: unknown) => {
        // A denied or unreachable approval is this agent's failure, not the other agents'.
        throw new Refused(`no sign-in made: ${e instanceof Error ? e.message : String(e)}`);
      },
    );
    try {
      installAgent(agent, contextOf(agent, source, url));
    } catch (e) {
      // A sign-in made for wiring that then refused would be left with nothing using it, unless
      // the agent was already wired to a file of its own: that one is what it still names.
      if (signIn !== "kept" && !hadOne) await dropGrant(path, ways);
      throw e;
    }
    return { name, sign_in: signIn, config: path };
  });
};

/** Takes each agent's wiring away, whichever source it was set up from, and ends its sign-in. */
export const removeAgents = (names: readonly AgentName[], source: Source) =>
  each(names, async (agent) => {
    const { path, url } = await placeOf(agent);
    const context = contextOf(agent, source, url);
    const signedIn = existsSync(path);
    const before = wiringOf(agent, context);
    uninstallAgent(agent, context);
    const removed = signedIn || !Bun.deepEquals(wiringOf(agent, context), before);
    await dropGrant(
      path,
      realWays(() => {}),
    );
    return { name: agent.name, removed };
  });

/** Every known agent: whether it is set up, who it writes as, and what `source` would change. */
export const listAgents = (source: Source) =>
  Promise.all(
    ADAPTERS.map(async (agent) => {
      const { path, url } = await placeOf(agent);
      const context = contextOf(agent, source, url);
      const wiring = wiringOf(agent, context);
      const author = await authorOf(path);
      return {
        name: agent.name,
        // The instructions alone don't say so: their file may be linked to another agent's.
        set_up:
          existsSync(path) ||
          wiring.mcp === "same" ||
          wiring.mcp === "differs" ||
          hasOurSkill(agent, context),
        signed_in: author !== undefined,
        author: author ?? null,
        ...wiring,
      };
    }),
  );
export type Listed = Awaited<ReturnType<typeof listAgents>>[number];
