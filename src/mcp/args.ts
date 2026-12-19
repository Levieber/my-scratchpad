// How the stdio server is told whose sign-in to use: a file or an agent's name on its command line,
// never a token, which would show in `ps` and in the agent's config file.
import { parseArgs } from "node:util";

import * as Effect from "effect/Effect";

import { agentFile, type SignIn } from "@/config/client";

/** The sign-in chosen by a file or an agent's name; neither leaves it to the environment. */
export const signInOf = ({
  file,
  agent,
}: {
  file?: string | undefined;
  agent?: string | undefined;
}) =>
  Effect.gen(function* () {
    if (file !== undefined && agent !== undefined)
      return yield* Effect.fail(new Error("Give --token-file or --agent, not both."));
    if (agent !== undefined) return yield* Effect.as(agentFile(agent), { agent } satisfies SignIn);
    return file === undefined ? undefined : ({ file } satisfies SignIn);
  });

/** The same, from a command line: `--token-file <path>` or `--agent <name>`. */
export const signInNamed = (argv: readonly string[]) =>
  Effect.suspend(() => {
    const { values } = parseArgs({
      args: [...argv],
      options: { "token-file": { type: "string" }, agent: { type: "string" } },
    });
    return signInOf({ file: values["token-file"], agent: values.agent });
  });
