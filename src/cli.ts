#!/usr/bin/env bun
// The `pad` executable (compiled by `bun run build:pad`, and the `bin` of package.json). It stays
// at this path; the commands are in cli/commands/, one file per area.
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as BunServices from "@effect/platform-bun/BunServices";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { login, logout, open, serve, status } from "@/cli/commands/connection";
import { ls, tags, views } from "@/cli/commands/find";
import { diff, history } from "@/cli/commands/history";
import { add, append, edit, rm, set, show } from "@/cli/commands/notes";
import { pin, pins, unpin } from "@/cli/commands/pins";
import { share, shares, unshare } from "@/cli/commands/shares";
import { exportCmd, importCmd } from "@/cli/commands/transfer";
import { trash } from "@/cli/commands/trash";
import { Author, pad } from "@/cli/root";
import { Client } from "@/client/client";
import { ClientConfig } from "@/config/client";

const commands = [
  add,
  ls,
  show,
  append,
  edit,
  set,
  rm,
  trash,
  pin,
  unpin,
  pins,
  share,
  unshare,
  shares,
  history,
  diff,
  exportCmd,
  importCmd,
  tags,
  views,
  status,
  login,
  logout,
  serve,
  open,
] as const;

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
