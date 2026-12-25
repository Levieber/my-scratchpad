// A server's executable: it serves, unless its arguments name one of its commands.
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as BunServices from "@effect/platform-bun/BunServices";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { convertImageCommand } from "@/modules/files/server/images/image-command";
import { VERSION } from "@/shared/domain/version";

import { resetPassword } from "./reset-password";
import { logged, teardown } from "./serve";

/** Runs `server` as the whole process, or the command its arguments name instead. */
export const runServerOr = <A, E>(server: Effect.Effect<A, E>) =>
  Command.make("pad-server", {}, () => logged(server)).pipe(
    Command.withDescription("Run the Scratchpad server"),
    Command.withSubcommands([resetPassword, convertImageCommand]),
    Command.run({ version: VERSION }),
    Effect.provide(BunServices.layer),
    // Each says its own failure: the server in its log, a command on stderr.
    BunRuntime.runMain({ teardown, disableErrorReporting: true }),
  );
