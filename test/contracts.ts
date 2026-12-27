// The files of contracts/, for the tests that hold them.
import { readData, Text } from "@scripts/data-file";
import * as Schema from "effect/Schema";

/** What does it in a client, or why the client can't. */
const Cell = Schema.Union([Text, Schema.Struct({ no: Text })]);
export type Cell = typeof Cell.Type;
const Clients = { pwa: Cell, pad: Cell, mcp: Cell, raycast: Cell };

export const clients = () =>
  readData(
    "contracts/clients.toml",
    Schema.Struct({
      feature: Schema.NonEmptyArray(
        Schema.Struct({
          area: Schema.Literals([
            "Notes",
            "History",
            "Signing in",
            "Trash",
            "Shares",
            "Views",
            "Data and the server",
          ]),
          name: Text,
          api: Schema.NonEmptyArray(Text),
          ...Clients,
          /** What a `pad-view` block does with it: views only. */
          block: Schema.optionalKey(Text),
        }),
      ),
      program: Schema.NonEmptyArray(Schema.Struct({ name: Text, ...Clients })),
    }),
  );

export const viewOptions = () =>
  readData(
    "contracts/view-options.toml",
    Schema.Struct({
      option: Schema.NonEmptyArray(Schema.Struct({ name: Text, pwa: Cell, block: Cell })),
    }),
  ).option;

export const httpExceptions = () =>
  readData(
    "contracts/http-exceptions.toml",
    Schema.Struct({
      exception: Schema.NonEmptyArray(
        Schema.Struct({
          name: Text,
          standard: Schema.String.pipe(Schema.check(Schema.isPattern(/RFC \d+/))),
          endpoints: Schema.Union([Schema.Literal("all"), Schema.NonEmptyArray(Text)]),
          exempts: Schema.optionalKey(Schema.Literals(["Location", "If-Match", "415"])),
          reason: Text,
        }),
      ),
    }),
  ).exception;
