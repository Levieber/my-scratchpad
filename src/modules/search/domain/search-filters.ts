// What narrows a search and the activity log besides words and tags: one definition of each filter,
// for the API's description, the typed client and the MCP tools.
import * as Schema from "effect/Schema";

const filter = <S extends Schema.Top>(schema: S, description: string) =>
  schema.annotate({ description });

/** How many notes a list has when nobody says. */
export const LIST_LIMIT = 50;
/** The most one answer has, whatever was asked: the rest is read from an `offset`. */
export const LIST_MOST = 500;

/** Who wrote and through what: a search's filters and the activity log's. */
export const WRITER_FILTERS = {
  author: filter(
    Schema.String,
    "`human`, `agent` (anyone who isn't the human) or an author's name such as `codex`; `claude` also finds what it wrote as `claude-code` or `claude-ai`",
  ),
  client: filter(
    Schema.String,
    "Only what was written through this client: `pwa`, `pad`, `mcp` or an app's name",
  ),
  caller: filter(Schema.String, "Only what was written by this program, such as `claude-code`"),
  model: filter(Schema.String, "Only what this AI model wrote, such as `claude-opus-5-5`"),
};

/** Where the notes are, and how a search reads its dates. */
export const NOTE_FILTERS = {
  parent: filter(
    Schema.String,
    "Only the notes directly under this page; `none` for those at the top",
  ),
  space: filter(
    Schema.String,
    "Only the notes in this Space (their `space_id`); `none` for those in none",
  ),
  pages: filter(
    Schema.Boolean,
    "`true`: only the pages, notes with a note under them (`subpages` above 0); with `parent=none`, the pages at the top",
  ),
  records: filter(
    Schema.Boolean,
    "`true`: include the notes under a page tagged `kind:records`. Without it, an everyday list (no `q`, tag, author, `in:` or `parent` other than `none`) leaves them out, as does a count; a search, a page's own notes (`parent=<id>`) and a saved view's search find them anyway",
  ),
  tz: filter(
    Schema.String,
    "The IANA time zone relative dates in a search (`today`, `7d`, `this-week`) are read in; UTC without one",
  ),
};

/** The values of some filters, each of which may be left out. */
export type FilterValues<Filters extends Record<string, Schema.Top>> = {
  [Name in keyof Filters]?: Filters[Name]["Type"] | undefined;
};
