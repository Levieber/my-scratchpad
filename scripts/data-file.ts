// Reads the TOML files people and programs share (contracts/, checklists/). A key that isn't known is
// refused: a misspelled one would otherwise drop what it says without a word.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as Schema from "effect/Schema";

import { readToml } from "@/shared/domain/toml";

/** The repository, wherever a script is run from. */
export const REPOSITORY = join(import.meta.dir, "..");

export const Text = Schema.String.pipe(
  Schema.check(Schema.makeFilter((s) => s.trim() !== "" || "says nothing")),
);

/** `file`'s data, by its path in the repository; throws, naming the file and what is wrong in it. */
export function readData<T, E>(file: string, schema: Schema.Codec<T, E>): T {
  try {
    const value = readToml(readFileSync(join(REPOSITORY, file), "utf8"));
    return Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })(value);
  } catch (error) {
    throw new Error(`${file}: ${String(error)}`, { cause: error });
  }
}
