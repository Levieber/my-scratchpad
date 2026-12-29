// The flags and arguments several commands share.
import * as Argument from "effect/cli/Argument";
import * as Flag from "effect/cli/Flag";

import { AGENT_NAME } from "@/config/client";

export const json = Flag.Boolean("json").pipe(
  Flag.withDescription("Machine-readable output"),
  Flag.withDefault(false),
);
/** Shared by every command, like `json`: whose sign-in the command uses. */
export const agent = Flag.String("agent").pipe(
  Flag.withDescription("Use this agent's own sign-in and write as it (default: PAD_AGENT)"),
  Flag.filter(
    (name) => AGENT_NAME.test(name),
    (name) => `"${name}" is not an agent name: lowercase letters, digits and dashes`,
  ),
  Flag.optional,
);
/**
 * Shared too, as a command either reads or writes: on one that lists, only what the model wrote.
 */
export const model = Flag.String("model").pipe(
  Flag.withDescription(
    "The AI model making the change (default: PAD_MODEL); on ls, export and activity, only what it wrote",
  ),
  Flag.optional,
);
/** A flag given any number of times. */
export const many = (name: string, description: string) =>
  Flag.String(name).pipe(Flag.atLeast(0), Flag.withDescription(description));
export const tag = many("tag", "Repeatable");
export const author = Flag.String("author").pipe(
  Flag.withDescription("human, agent, or an author's name"),
  Flag.optional,
);
export const client = Flag.String("client").pipe(
  Flag.withDescription(
    "Only what was written through this client: pwa, pad, mcp, or an app's name",
  ),
  Flag.optional,
);
export const caller = Flag.String("caller").pipe(
  Flag.withDescription("Only what was written by this program, such as claude-code"),
  Flag.optional,
);
export const limit = Flag.Int("limit").pipe(Flag.withAlias("n"), Flag.optional);
export const title = Flag.String("title").pipe(Flag.withAlias("t"), Flag.optional);
/** The Space a search keeps to, or (`none`) the notes in none. */
export const space = Flag.String("space").pipe(
  Flag.withDescription("A Space's note id: only the notes in it; none for those in no Space"),
  Flag.optional,
);
/** The page a note goes under, or (`none`) the top. */
export const parent = Flag.String("parent").pipe(
  Flag.withDescription("A page's id to put it under, or none for the top"),
  Flag.optional,
);
/** The zone relative dates are read in, in place of this device's. */
export const tz = Flag.String("tz").pipe(
  Flag.withDescription(
    "The IANA time zone today and 7d are read in (Europe/Lisbon); this device's without it",
  ),
  Flag.optional,
);
export const id = Argument.String("id");
export const ids = Argument.String("id").pipe(Argument.atLeast(1));
export const words = (name: string) => Argument.String(name).pipe(Argument.variadic());
/** A write based on the note's version (its updated_at): refused if the note changed since. */
export const ifMatch = Flag.String("if-match").pipe(
  Flag.withDescription("The note's updated_at you based this on: refused if it changed since"),
  Flag.optional,
);
