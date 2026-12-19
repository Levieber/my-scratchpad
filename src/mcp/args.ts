// How the stdio server is told whose sign-in to use: a file or an agent's name on its command line,
// never a token, which would show in `ps` and in the agent's config file.
import { parseArgs } from "node:util";

import * as Effect from "effect/Effect";

import { agentFile } from "@/config/client";

/** The sign-in file named by `--token-file <path>` or `--agent <name>`; none for `pad login`'s own. */
export const signInFile = (argv: readonly string[]) =>
  Effect.gen(function* () {
    const { values } = parseArgs({
      args: [...argv],
      options: { "token-file": { type: "string" }, agent: { type: "string" } },
    });
    if (values["token-file"] !== undefined && values.agent !== undefined)
      return yield* Effect.fail(new Error("Give --token-file or --agent, not both."));
    if (values.agent !== undefined) return yield* agentFile(values.agent);
    return values["token-file"];
  });
