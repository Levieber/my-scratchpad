#!/usr/bin/env bun
// The `pad` executable (compiled by `bun run build:pad`, and the `bin` of package.json). It stays
// at this path; the commands are in cli/commands/, one file per area.
import { format } from "node:util";

import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as BunServices from "@effect/platform-bun/BunServices";
import * as CliOutput from "effect/cli/CliOutput";
import * as Command from "effect/cli/Command";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { commands } from "@/cli/commands/all";
import { operationOf } from "@/cli/operation";
import { lostOutput, writeOut } from "@/cli/output";
import { Author, pad } from "@/cli/root";
import { updateCheck } from "@/cli/update";
import { Client } from "@/client/client";
import { ClientConfig, givenModel, releasesApi, updateCheckOff } from "@/config/client";
import { configFile } from "@/config/env";
import { convertImageCommand } from "@/modules/files/server/images/image-command";
import { VERSION } from "@/shared/domain/version";

// Checks GitHub every few hours (15 min retry on failure) and prints a line on stderr when a newer
// release is cached or found. Never for `serve` and `mcp`, which run for days and whose stderr is
// a log, nor where it would be noise (`update` says it itself, and --version and --help are asked
// for), and never able to fail the command.
const QUIET = new Set([
  "serve",
  "mcp",
  "update",
  convertImageCommand.name,
  "--version",
  "--help",
  "-h",
]);
const notice = Effect.gen(function* () {
  if (process.argv.slice(2).some((a) => QUIET.has(a))) return;
  const statePath = yield* configFile("update-check.json");
  const [off, api] = [yield* updateCheckOff, yield* releasesApi];
  const line = yield* Effect.promise(() =>
    updateCheck({
      statePath,
      current: VERSION,
      off,
      fetchFn: fetch,
      api,
    }),
  );
  if (line) yield* Console.error(line);
});

/** The sign-in `--agent` or the environment chooses, and the API client that uses it. */
const signedIn = (given: { agent: Option.Option<string>; model: Option.Option<string> }) => {
  const chosen = Option.map(given.agent, (agent) => ({ agent }));
  const config = ClientConfig.layerAt(Option.getOrUndefined(chosen));
  const client = Effect.gen(function* () {
    const author = yield* Author;
    const usual = yield* givenModel;
    const model = Option.getOrUndefined(Option.orElse(given.model, () => usual));
    const operation = operationOf(process.argv.slice(2), commands);
    return Client.layer("pad", { author, model, operation }, config);
  });
  return Layer.merge(Layer.unwrap(client), config);
};

// The help that comes with a mistyped command goes to stderr with its error: stdout is what a pipe
// reads, and `pad mcp` speaks the protocol on it.
const stderrAlone: Console.Console = Object.assign(Object.create(console), {
  log: console.error.bind(console),
});
// Help and completions too are no use to a script when they never reached its file.
const written: Console.Console = Object.assign(Object.create(console), {
  log: (...args: unknown[]) => writeOut(`${format(...args)}\n`),
});
const allWritten = Effect.sync(() => {
  const lost = lostOutput();
  if (!lost) return;
  console.error(`pad: ${lost}`);
  process.exitCode = 1;
});
const presenter = CliOutput.layerPresenter({
  present: (event) => {
    const shown = CliOutput.defaultPresenter.present(event);
    return event._tag === "InvalidInvocation"
      ? Effect.provideService(shown, Console.Console, stderrAlone)
      : shown;
  },
});

// Not provided to `pad` as a whole: `pad serve` converts each image in another process of this
// program, and what decodes anyone's image has no use for a person's sign-in.
const withSignIn = Command.provide(Layer.unwrap(Effect.map(pad, signedIn)));
// What they have in common: each takes its own input, which nothing here reads.
type AnyCommand = Command.Command<
  string,
  unknown,
  object,
  unknown,
  Client | ClientConfig | Command.CommandContext<"pad"> | Command.Environment
>;

pad.pipe(
  Command.withSubcommands([
    ...commands.map((command) => withSignIn(command as AnyCommand)),
    convertImageCommand,
  ]),
  Command.run({ version: VERSION }),
  (run) => Effect.andThen(notice, run),
  Effect.ensuring(allWritten),
  Effect.provideService(Console.Console, written),
  Effect.provide(Layer.merge(BunServices.layer, presenter)),
  BunRuntime.runMain,
);
