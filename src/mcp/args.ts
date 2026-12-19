// How the stdio server is told whose sign-in to use: a file or an agent's name on its command line,
// never a token, which would show in `ps` and in the agent's config file.
import { parseArgs } from "node:util";

import * as Effect from "effect/Effect";

import { agentFile, type SignIn } from "@/config/client";

/** The sign-in named by `--token-file <path>` or `--agent <name>`; none leaves it to the environment. */
export const signInNamed = (argv: readonly string[]) =>
  Effect.gen(function* () {
    const { values } = parseArgs({
      args: [...argv],
      options: { "token-file": { type: "string" }, agent: { type: "string" } },
    });
    if (values["token-file"] !== undefined && values.agent !== undefined)
      return yield* Effect.fail(new Error("Give --token-file or --agent, not both."));
    if (values.agent !== undefined)
      return yield* Effect.as(agentFile(values.agent), { agent: values.agent } satisfies SignIn);
    const file = values["token-file"];
    return file === undefined ? undefined : ({ file } satisfies SignIn);
  });
