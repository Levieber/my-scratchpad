// Setting up the coding agents on this machine, each with a narrow sign-in of its own. What it
// writes where is in cli/agents/, loaded only here: no other command needs it.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";

import { AGENT_NAMES } from "@/cli/agents/names";
import type { Failed, Listed, Source } from "@/cli/agents/wiring";
import { padCommand } from "@/cli/program";
import { notAnAgents, out, reported, usage } from "@/cli/root";
import { ApiError } from "@/client/client";

const load = Effect.promise(() => import("@/cli/agents/wiring"));

const doing = <A>(act: () => Promise<A>) =>
  Effect.tryPromise({
    try: act,
    catch: (e) => new ApiError({ status: 1, message: e instanceof Error ? e.message : String(e) }),
  });

/** The agents run this very program, which carries the skill it writes. */
const sourceOf = ({ builtInSkill }: { builtInSkill: Source["skill"] }): Source => {
  const [command, ...before] = padCommand();
  return {
    server: (agent) => ({ command: command!, args: [...before, "mcp", "--agent", agent] }),
    skill: builtInSkill,
  };
};

const say = (line: string) => void process.stderr.write(`${line}\n`);

const isFailed = (result: object): result is Failed => "error" in result;

/** Prints how each agent went, the ones that failed on stderr, and fails if any did. */
const outcome = <A extends object>(results: readonly (A | Failed)[], line: (done: A) => string) =>
  Effect.gen(function* () {
    const failed = results.filter(isFailed);
    const done = results.filter((r): r is A => !isFailed(r));
    yield* out(results, () => done.map(line).join("\n"));
    if (failed.length > 0)
      yield* new ApiError({
        status: 1,
        message: failed.map((f) => `${f.name}: ${f.error}`).join("\npad: "),
      });
  });

const names = Argument.Literals("name", AGENT_NAMES).pipe(
  Argument.variadic({ min: 1 }),
  Argument.withDescription("The agent's name; repeatable"),
);

const SIGNED_IN = {
  kept: "its sign-in kept",
  granted: "signed in",
  open: "the server asks for no token",
};

const add = Command.make(
  "add",
  {
    names,
    scope: Flag.String("scope").pipe(
      Flag.withDescription(
        "Also allow this in its sign-in, such as notes:delete:self; repeatable. Without it, only the defaults",
      ),
      Flag.atLeast(0),
    ),
  },
  Effect.fn(function* (a) {
    yield* notAnAgents("pad agent add");
    const { scopesFor } = yield* Effect.promise(() => import("@/cli/agents/grant"));
    const scopes = yield* Effect.try({
      try: () => scopesFor(a.scope),
      catch: (e) => usage((e as Error).message),
    });
    const agents = yield* load;
    const results = yield* doing(() => agents.addAgents(a.names, scopes, sourceOf(agents), say));
    if (results.some((r) => !isFailed(r)))
      say("Restart the agents' sessions to pick up the MCP server and the skill.");
    yield* outcome(results, (r) => `${r.name}  set up, ${SIGNED_IN[r.sign_in]}`);
  }, reported),
).pipe(
  Command.withDescription(
    "Set agents up: each signs in through the browser and gets the MCP server, skill, instructions and permissions",
  ),
);

const remove = Command.make(
  "remove",
  { names },
  Effect.fn(function* (a) {
    yield* notAnAgents("pad agent remove");
    const agents = yield* load;
    const results = yield* doing(() => agents.removeAgents(a.names, sourceOf(agents)));
    yield* outcome(results, (r) => `${r.name}  ${r.removed ? "removed" : "wasn't set up"}`);
  }, reported),
).pipe(
  Command.withAlias("rm"),
  Command.withDescription("Undo what add wrote for these agents, and end their sign-ins"),
);

const PARTS = { mcp: "MCP entry", skill: "skill", instructions: "instructions" } as const;

const listedLine = (a: Listed) => {
  const name = a.name.padEnd(Math.max(...AGENT_NAMES.map((n) => n.length)));
  if (!a.set_up) return `${name}  not set up`;
  const parts = Object.keys(PARTS) as (keyof typeof PARTS)[];
  const off = (["differs", "missing", "unreadable"] as const).flatMap((state) => {
    const those = parts.filter((part) => a[part] === state).map((part) => PARTS[part]);
    return those.length > 0 ? [`${state}: ${those.join(", ")}`] : [];
  });
  return [
    `${name}  set up, ${a.signed_in ? `writes as ${a.author}` : "not signed in"}`,
    ...off,
    ...(off.length > 0 || !a.signed_in ? [`pad agent add ${a.name} refreshes it`] : []),
  ].join("; ");
};

const list = Command.make(
  "list",
  {},
  Effect.fn(function* () {
    const agents = yield* load;
    const listed = yield* doing(() => agents.listAgents(sourceOf(agents)));
    yield* out(listed, () => listed.map(listedLine).join("\n"));
  }, reported),
).pipe(
  Command.withAlias("ls"),
  Command.withDescription(
    "Each agent: whether it is set up, who it writes as, and what differs from what this pad would write",
  ),
);

export const agent = Command.make("agent").pipe(
  Command.withDescription("Connect a coding agent to the scratchpad: pad agent add <name>"),
  Command.withSubcommands([add, remove, list]),
);
