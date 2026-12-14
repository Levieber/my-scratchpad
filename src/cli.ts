#!/usr/bin/env bun
// The `pad` executable (compiled by `bun run build:pad`, and the `bin` of package.json). It stays
// at this path; the commands are in cli/commands/, one file per area.
import { dirname, join } from "node:path";

import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as BunServices from "@effect/platform-bun/BunServices";
import * as CliOutput from "effect/cli/CliOutput";
import * as Command from "effect/cli/Command";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { formatter } from "@/cli/chrome";
import { commands } from "@/cli/commands/all";
import { t } from "@/cli/i18n";
import { Author, pad } from "@/cli/root";
import { updateCheck, RELEASES_API } from "@/cli/update";
import { Client } from "@/client/client";
import { ClientConfig } from "@/config/client";
import { VERSION } from "@/shared/version";

// Once a day, a line on stderr when a newer release is out. Never for `serve`, which runs for
// days and has a log of its own, nor where it would be noise (`update` says it itself, and
// --version and --help are asked for), and never able to fail the command.
const QUIET = new Set(["serve", "update", "--version", "--help", "-h"]);
const notice = Effect.gen(function* () {
  if (process.argv.slice(2).some((a) => QUIET.has(a))) return;
  const { path } = yield* ClientConfig;
  const line = yield* Effect.promise(() =>
    updateCheck({
      text: t,
      statePath: join(dirname(path), "update-check.json"),
      current: VERSION,
      env: process.env,
      fetchFn: fetch,
      api: process.env["PAD_RELEASES_API"] || RELEASES_API,
    }),
  );
  if (line) yield* Console.error(line);
});

pad.pipe(
  Command.withSubcommands(commands),
  Command.run({ version: VERSION }),
  (run) => Effect.andThen(notice, run),
  Effect.provide(
    Layer.mergeAll(
      // English is what Effect writes by itself.
      t.lang === "en" ? Layer.empty : CliOutput.layer(formatter(t)),
      Layer.unwrap(
        Effect.gen(function* () {
          return Client.layer(yield* Author);
        }),
      ),
      ClientConfig.layer,
      BunServices.layer,
    ),
  ),
  BunRuntime.runMain,
);
