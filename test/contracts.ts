// Reads the files of contracts/ for the tests that hold them. A key that isn't known is refused: a
// misspelled one would otherwise drop what it says without a word.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "@test/support";
import * as Schema from "effect/Schema";

import { readToml } from "@/shared/domain/toml";

const Text = Schema.String.pipe(
  Schema.check(Schema.makeFilter((s) => s.trim() !== "" || "says nothing")),
);
/** What does it in a client, or why the client can't. */
const Cell = Schema.Union([Text, Schema.Struct({ no: Text })]);
export type Cell = typeof Cell.Type;
const Clients = { pwa: Cell, pad: Cell, mcp: Cell, raycast: Cell };

const read = <T, E>(file: string, schema: Schema.Codec<T, E>): T => {
  try {
    const value = readToml(readFileSync(join(ROOT, "contracts", file), "utf8"));
    return Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })(value);
  } catch (error) {
    throw new Error(`contracts/${file}: ${String(error)}`, { cause: error });
  }
};

export const clients = () =>
  read(
    "clients.toml",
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
  read(
    "view-options.toml",
    Schema.Struct({
      option: Schema.NonEmptyArray(Schema.Struct({ name: Text, pwa: Cell, block: Cell })),
    }),
  ).option;

export const httpExceptions = () =>
  read(
    "http-exceptions.toml",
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
