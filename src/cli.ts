#!/usr/bin/env bun
// The `pad` executable (compiled by `bun run build:pad`, and the `bin` of package.json). It stays
// at this path; the commands are in cli/commands/, one file per area.
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as BunServices from "@effect/platform-bun/BunServices";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { commands } from "@/cli/commands/all";
import { Author, pad } from "@/cli/root";
import { Client } from "@/client/client";
import { ClientConfig } from "@/config/client";

pad.pipe(
  Command.withSubcommands(commands),
  Command.run({ version: "0.1.0" }),
  Effect.provide(
    Layer.mergeAll(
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
