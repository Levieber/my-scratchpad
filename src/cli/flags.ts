// The flags and arguments several commands share.
import * as Argument from "effect/cli/Argument";
import * as Flag from "effect/cli/Flag";

import { t } from "@/cli/i18n";

export const json = Flag.Boolean("json").pipe(
  Flag.withDescription(t.cli.help.json),
  Flag.withDefault(false),
);
/** A flag given any number of times. */
export const many = (name: string, description: string) =>
  Flag.String(name).pipe(Flag.atLeast(0), Flag.withDescription(description));
export const tag = many("tag", t.cli.help.repeatable);
export const author = Flag.String("author").pipe(
  Flag.withDescription(t.cli.help.author),
  Flag.optional,
);
export const limit = Flag.Int("limit").pipe(Flag.withAlias("n"), Flag.optional);
export const title = Flag.String("title").pipe(Flag.withAlias("t"), Flag.optional);
/** The Space a search keeps to, or (`none`) the notes in none. */
export const space = Flag.String("space").pipe(
  Flag.withDescription(t.cli.help.space),
  Flag.optional,
);
/** The page a note goes under, or (`none`) the top. */
export const parent = Flag.String("parent").pipe(
  Flag.withDescription(t.cli.help.parent),
  Flag.optional,
);
/** The zone relative dates are read in, in place of this device's. */
export const tz = Flag.String("tz").pipe(Flag.withDescription(t.cli.help.tz), Flag.optional);
export const id = Argument.String("id");
export const words = (name: string) => Argument.String(name).pipe(Argument.variadic());
/** A write based on the note's version (its updated_at): refused if the note changed since. */
export const ifMatch = Flag.String("if-match").pipe(
  Flag.withDescription(t.cli.help.ifMatch),
  Flag.optional,
);
