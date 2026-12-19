#!/usr/bin/env bun
// The `pad` executable (compiled by `bun run build:pad`, and the `bin` of package.json). It stays
// at this path; the commands are in cli/commands/, one file per area.
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as BunServices from "@effect/platform-bun/BunServices";
import * as Command from "effect/cli/Command";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { commands } from "@/cli/commands/all";
import { Author, pad } from "@/cli/root";
import { updateCheck, RELEASES_API } from "@/cli/update";
import { Client } from "@/client/client";
import { ClientConfig } from "@/config/client";
import { configFile } from "@/config/env";
import { VERSION } from "@/shared/version";

// Once a day, a line on stderr when a newer release is out. Never for `serve`, which runs for
// days and has a log of its own, nor where it would be noise (`update` says it itself, and
// --version and --help are asked for), and never able to fail the command.
const QUIET = new Set(["serve", "update", "--version", "--help", "-h"]);
const notice = Effect.gen(function* () {
  if (process.argv.slice(2).some((a) => QUIET.has(a))) return;
  const statePath = yield* configFile("update-check.json");
  const line = yield* Effect.promise(() =>
    updateCheck({
      statePath,
      current: VERSION,
      env: process.env,
      fetchFn: fetch,
      api: process.env["PAD_RELEASES_API"] || RELEASES_API,
    }),
  );
  if (line) yield* Console.error(line);
});

/** The sign-in `--agent` or the environment chooses, and the API client that uses it. */
const signedIn = (agent: Option.Option<string>) => {
  const chosen = Option.map(agent, (name) => ({ agent: name }));
  const config = ClientConfig.layerAt(Option.getOrUndefined(chosen));
  return Layer.merge(
    Layer.unwrap(Effect.map(Author, (author) => Client.layer("pad", author, config))),
    config,
  );
};

pad.pipe(
  Command.withSubcommands(commands),
  Command.provide(({ agent }) => signedIn(agent)),
  Command.run({ version: VERSION }),
  (run) => Effect.andThen(notice, run),
  Effect.provide(BunServices.layer),
  BunRuntime.runMain,
);
