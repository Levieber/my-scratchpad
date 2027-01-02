// Which flags of a command can't go together. Its help and the refusal both come from here, so
// neither is written by hand, and a flag that is added has to say it.
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { usage } from "@/cli/root";
import type { ApiError } from "@/client/client";
import { type Apart, apartSaid, clashIn } from "@/shared/domain/apart";

const free = (...flags: string[]): Apart => Object.fromEntries(flags.map((flag) => [flag, []]));

/**
 * Each command with two or more flags of its own, by its full name. A flag that every command takes
 * (`--json`), or that only fits another's value, is refused where the command reads it. One that
 * would change nothing beside another can't go with it: whoever typed it takes the answer for
 * what they asked.
 */
export const APART = {
  add: free("title", "tag", "parent", "template"),
  ls: {
    ...free("tag", "author", "client", "caller", "parent", "space", "pages", "records", "limit"),
    ...free("tz", "sort", "formula", "input"),
    count: ["limit", "sort", "formula", "input"],
    ids: ["count"],
  },
  show: {
    link: [],
    body: [],
    outline: ["body"],
    section: ["body", "outline"],
    lines: ["body", "outline", "section"],
    // A past revision is read whole, and its body alone is that too.
    rev: ["outline", "section", "lines"],
  },
  replace: free("all", "if-match"),
  set: {
    body: [],
    file: ["body"],
    tag: [],
    "clear-tags": ["tag"],
    "add-tag": ["tag", "clear-tags"],
    "remove-tag": ["tag", "clear-tags"],
    ...free("title", "parent", "if-match", "update-links"),
  },
  share: {
    ...free("embeds", "links", "address", "tz"),
    // It lists what each of the two would share, and shares nothing.
    preview: ["embeds", "links", "address"],
    renew: ["embeds", "links", "preview", "tz"],
  },
  history: free("limit", "property", "date", "since", "until", "author", "order", "tz"),
  diff: { since: [], from: ["since"], to: [] },
  activity: {
    ...free("author", "client", "caller", "since", "target", "reviewed"),
    unreviewed: ["reviewed"],
    ...free("limit", "offset"),
    count: ["limit", "offset"],
  },
  // What a note uses is never unused.
  files: { note: [], unused: ["note"] },
  "files add": free("note", "alt"),
  export: {
    ...free("query", "tag", "author", "client", "caller", "parent", "space", "tz"),
    ...free("no-history", "deleted"),
  },
  totals: free("formula", "input", "total", "group", "sort", "tz"),
  try: free("note", "notes", "query", "today", "tz"),
  form: free("field", "form", "tz"),
  "views add": free("layout", "options", "sort"),
  "views set": free("query", "layout", "options", "sort"),
  "token create": free("name", "scope", "author", "client", "caller", "expires", "tag"),
  api: free("method", "raw-field", "field", "input", "header", "include"),
} satisfies Record<string, Apart>;

const dashed = (flag: string) => `--${flag}`;

/** The name a command's input has for a flag: `clearTags` for `clear-tags`. */
const inputKey = (flag: string) =>
  flag.replaceAll(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

const isGiven = (value: unknown) =>
  Option.isOption(value)
    ? Option.isSome(value)
    : Array.isArray(value)
      ? value.length > 0
      : value === true;

/** A command's work, refused before it starts when flags that can't go together were given. */
export const keptApart =
  (command: keyof typeof APART) =>
  <A, E, R>(work: Effect.Effect<A, E, R>, input: object): Effect.Effect<A, E | ApiError, R> => {
    const given = new Map<string, unknown>(Object.entries(input));
    const clash = clashIn(APART[command], (flag) => isGiven(given.get(inputKey(flag))));
    if (!clash) return work;
    const [flag, other] = clash.map(dashed);
    return Effect.fail(usage(`${flag} can't go with ${other}: leave one of them out.`));
  };

/** What a command does, and in its own help which of its flags can't go together. */
export const describedApart =
  (command: keyof typeof APART, does: string) =>
  <const Name extends string, Input, ContextInput, E, R>(
    self: Command.Command<Name, Input, ContextInput, E, R>,
  ) =>
    self.pipe(
      Command.withShortDescription(does),
      Command.withDescription(`${does}.\n\n${apartSaid(APART[command], dashed)}`),
    );
