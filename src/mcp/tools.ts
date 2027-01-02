// The tools Claude gets: names, descriptions and the shape of what each takes. What they do is in
// handlers.ts.
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ApiError } from "@/client/client";
import { COMPONENT_NAMES } from "@/modules/blocks/domain/components";
import { DOCS_LANGS } from "@/modules/docs/domain/docs";
import { PLAYGROUND_LIMITS } from "@/modules/docs/domain/playground";
import { NOTE_FILTERS, WRITER_FILTERS } from "@/modules/search/domain/search-filters";
import { asCode, SEARCH_OPERATORS } from "@/modules/search/domain/search-operators";
import { SHARE_ADDRESSES } from "@/modules/sharing/domain/share-address";
import { LAYOUT_KEYS, TABLE_COLUMNS } from "@/modules/views/domain/layouts";
import { NoteId } from "@/shared/domain/domain";

import { declared, type ToolName } from "./answers";
import { apartText } from "./apart";

const described = <S extends Schema.Top>(schema: S, description: string) =>
  schema.annotate({ description });

/** Shared filters as a tool takes them: each may be left out. */
const optional = <Filters extends Schema.Struct.Fields>(filters: Filters) =>
  Schema.Struct(filters).mapFields(Struct.map(Schema.optional)).fields;

const tags = Schema.optional(
  described(
    Schema.mutable(Schema.Array(Schema.String)),
    "Lowercase tags, e.g. ['project-x', 'todo']",
  ),
);
const limit = Schema.optional(
  described(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })), "Default 20"),
);
const id = Schema.String;
const parentId = Schema.optional(
  described(
    Schema.NullOr(Schema.String),
    "The id of the page to put it under (a project's page, say); null moves it to the top",
  ),
);

/** What an agent's program is told a tool does, to choose when to ask the person. */
type Hints = {
  /** Overwrites or removes something, even when it can be brought back. */
  destructive: boolean;
  /** A second call with the same arguments changes nothing more. */
  idempotent: boolean;
  /** Reaches people or systems outside the scratchpad. */
  openWorld: boolean;
};

/** All of them: one left out is announced as the worst case. */
const hinted = <T extends Tool.Any>(made: T, hints: Hints & { readonly: boolean }) =>
  made
    .annotate(Tool.Readonly, hints.readonly)
    .annotate(Tool.Destructive, hints.destructive)
    .annotate(Tool.Idempotent, hints.idempotent)
    .annotate(Tool.OpenWorld, hints.openWorld) as T;

const READS = { readonly: true, destructive: false, idempotent: true, openWorld: false };

// Every tool answers with the API's JSON (answers.ts), and fails with its error (calls.ts).
const tool = <const Name extends ToolName, Fields extends Schema.Struct.Fields>(
  name: Name,
  description: string,
  fields: Fields,
) =>
  Tool.make(name, {
    description: `${description}${apartText(name)}`,
    parameters: Schema.Struct(fields),
    success: declared(name),
    failure: ApiError,
  });

/** A tool that only reads. */
const read = <const Name extends ToolName, Fields extends Schema.Struct.Fields>(
  name: Name,
  description: string,
  fields: Fields,
) => hinted(tool(name, description, fields), READS);

// Tool.make's default parameters: an empty Struct doesn't encode to the object schema MCP needs.
const bare = <const Name extends ToolName>(name: Name, description: string) =>
  hinted(
    Tool.make(name, {
      description,
      success: declared(name),
      failure: ApiError,
    }),
    READS,
  );

/** A tool that changes something, which may say the model making the change (author.ts reads it). */
const change = <const Name extends ToolName, Fields extends Schema.Struct.Fields>(
  name: Name,
  hints: Hints,
  description: string,
  fields: Fields,
) =>
  hinted(
    tool(name, description, {
      ...fields,
      model: Schema.optional(
        described(
          Schema.String,
          "The id of the model you are (`claude-opus-5-5`), recorded with the change; leave it out if you don't know",
        ),
      ),
    }),
    { readonly: false, ...hints },
  );

const noteFilters = optional(NOTE_FILTERS);
const { tz } = noteFilters;
const writerFilters = optional(WRITER_FILTERS);

// A saved view's `options.formulas`, passed on so the numbers are the view's, and the values they read.
const formulaParam = described(
  Schema.Array(Schema.String),
  "Values computed for each note, `name = expression` (`days_left = days(today(), due)`); they read properties, input values and earlier formulas, and a total can sum them. Notes answer with `computed`",
);
const inputParam = described(
  Schema.Array(Schema.String),
  "Values the formulas read, `name=value` (`usd_brl=5.40`, `limit=usd 10`, `due=2026-12-31`), as a note's `pad-input` blocks hold them",
);

/**
 * What narrows a search besides its words: scratchpad_search's and scratchpad_count's. `space` and
 * `records` say what the other tools call things.
 */
const searchFilters = {
  tags: Schema.optional(described(Schema.Array(Schema.String), "Notes must carry all of these")),
  ...writerFilters,
  ...noteFilters,
  space: Schema.optional(
    described(
      Schema.String,
      "Only the notes in this Space (its note's id, as scratchpad_spaces lists them); none for those in no Space",
    ),
  ),
  records: Schema.optional(
    described(
      Schema.Boolean,
      "true: include the entry notes under a kind:records page, which a plain list leaves out (a search with a query, tag or author, or a page's own notes, finds them anyway)",
    ),
  ),
};

const Search = read(
  "scratchpad_search",
  "List or full-text search the user's scratchpad notes. Most recently updated first, unless `sort` names a column or a property. Answers `notes`, as previews with the length of each (`chars`), and `problems` when something in the query can't be read as an operator or a condition (it then finds less than was meant); use scratchpad_get to read one.",
  {
    query: Schema.optional(
      described(
        Schema.String,
        `Full-text search terms; omit to list recent notes. Also takes operators: ${asCode(SEARCH_OPERATORS.map((o) => o.example))}. The \`search\` page of scratchpad_docs says what each finds`,
      ),
    ),
    ...searchFilters,
    sort: Schema.optional(
      described(
        Schema.String,
        "Order by a column (`title`, `tags`, `author`, `progress`, `updated`) or a property (`due`, the tags `due:<value>`; notes without it come last); `-` before it for descending (`-due`), `-abs(amount)` by magnitude, sign aside. A saved view's own order is in its `options.sort`",
      ),
    ),
    formula: Schema.optional(formulaParam),
    input: Schema.optional(inputParam),
    limit,
    offset: Schema.optional(
      described(
        Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
        "Skip this many matches, to page past `limit` (limit 100, offset 100 is the second hundred)",
      ),
    ),
  },
).annotate(Tool.Title, "Search scratchpad");

const Count = read(
  "scratchpad_count",
  "Count the user's scratchpad notes a search finds, every page of them: the same search as scratchpad_search, answering `count`, and `problems` as it does.",
  {
    query: Schema.optional(
      described(Schema.String, "Search terms and operators, as scratchpad_search takes them"),
    ),
    ...searchFilters,
  },
).annotate(Tool.Title, "Count notes");

const Totals = read(
  "scratchpad_totals",
  'Totals of the notes a search finds, computed over every match (not a page): each `total` is `Name = formula` (`Spent = abs(sum(amount))`, `Bills = count()`, `Average = round(avg(amount), 2)`; functions sum avg min max count round abs percent if whole total running_sum history history_first history_prev history_at history_count history_distinct). `history("Rent", "amount", max(value))` reads a note\'s past values (name it by id or title). `running_sum(amount, brl 100)` is a balance: with `group` by month each group holds everything up to it, and as a formula for each note it needs the list\'s `sort`. Money keeps its currency (one figure per currency, never converted). `group` is a prefix ending in `:` (`category:`) or `month:<date property>`. Answers { totals: [{ name, value }], groups: [{ key, totals }] }; a bad formula fails with its position.',
  {
    query: Schema.optional(
      described(Schema.String, "Search terms and operators, as scratchpad_search takes them"),
    ),
    total: described(
      Schema.Array(Schema.String),
      "Each total as `Name = formula`, e.g. `Spent = abs(sum(amount))`",
    ),
    group: Schema.optional(
      described(Schema.String, "`category:` (a prefix's values) or `month:<date property>`"),
    ),
    formula: Schema.optional(formulaParam),
    input: Schema.optional(inputParam),
    sort: Schema.optional(
      described(
        Schema.String,
        "The order a total over a `running_sum` formula adds up in (`date`)",
      ),
    ),
    tz,
  },
).annotate(Tool.Title, "Totals of a search");

/**
 * What a note's text may cost an agent before it asks for it: about 4,000 tokens, paid again on
 * every turn after. A longer one answers its outline, and a part of it is cut here.
 */
export const LONG_NOTE_CHARS = 16_000;

const SAVED =
  "Answers the note's id, title and new `updated_at`, not its text (scratchpad_get reads it).";
const TELLS = `${SAVED} Mistakes in the text don't refuse it: read \`problems\` in the answer, and fix what it names.`;

const Get = read(
  "scratchpad_get",
  `Read one scratchpad note: its markdown \`body\`, and \`problems\`, what is wrong in its component blocks and its schedule. A note over ${LONG_NOTE_CHARS} characters answers \`sections\` in place of \`body\`, each with its \`name\`, lines and size: call again with \`section\` or \`lines\` for what you need of it, or with \`full\` for all of it. A part comes in \`part\`, at most ${LONG_NOTE_CHARS} characters at a time. \`left_out\` says what is missing from an answer and how to read it. Change a part with scratchpad_replace, never by saving it as the body with scratchpad_update, which loses the rest.`,
  {
    id: Schema.optional(described(Schema.String, "The note's id")),
    link: Schema.optional(
      described(
        Schema.NonEmptyString,
        "In place of `id`: what a [[link]] in a note names, a title or an id, to read the note it opens (`Packing list` for [[Packing list]] or [[Packing list|the list]])",
      ),
    ),
    section: Schema.optional(
      described(
        Schema.NonEmptyString,
        "Only this section, by its `name` in `sections` (`May > Tasks`), with the deeper ones in it",
      ),
    ),
    lines: Schema.optional(
      described(
        Schema.NonEmptyString,
        "Only these lines, counted from 1: `12-40`, `12`, or `12-` to the end",
      ),
    ),
    from_char: Schema.optional(
      described(
        Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
        "To go on with a part that was cut: the `from_char` in its `left_out`, with the same `section` or `lines`",
      ),
    ),
    full: Schema.optional(
      described(
        Schema.Boolean,
        "true: the whole `body`, however long. Only when the task needs all of it",
      ),
    ),
  },
).annotate(Tool.Title, "Read note");

const Links = read(
  "scratchpad_links",
  "See which notes link to a note (backlinks, as previews; use scratchpad_get for the full body) and which notes it links to with [[…]] (each with the note it names, or null when no note has that id or title).",
  { id },
).annotate(Tool.Title, "Note links");

const Files = read(
  "scratchpad_files",
  "List the files of the scratchpad, or only those a note shows or links to: each one's id, name, type, size and address (`/api/files/<id>`, as the note's markdown has it), newest first, with the notes that use it (`used_in`) or when it is removed for being unused (`remove_at`), and the space left. It answers what a file is, not its contents: save one with `pad files get <id>`. To add a file to a note, run `pad files add <path> --note <id>`; for an image, say what it shows with `--alt`.",
  { note: Schema.optional(described(Schema.String, "A note's id: only its files")) },
).annotate(Tool.Title, "Files");

const Create = change(
  "scratchpad_create",
  { destructive: false, idempotent: false, openWorld: false },
  `Create a scratchpad note (markdown). Title defaults to the body's first line. A [[Title]] link in the body is stored as [[id|Title]], so it keeps pointing at that note after a rename. With \`template\` (a note tagged kind:template, as scratchpad_templates lists them) the note is made from it: its title, body and tags, with {{date}}, {{time}}, {{datetime}} and {{title}} filled in; a body or title given here replaces the template's, tags join them. ${TELLS}`,
  {
    id: Schema.optional(
      described(
        NoteId,
        "A id of your choosing (8-64 letters, digits, `_` or `-`) so a retry can't make the note twice: a second create with it fails with noteExists",
      ),
    ),
    body: Schema.optional(Schema.String),
    title: Schema.optional(Schema.String),
    tags,
    parent_id: parentId,
    template: Schema.optional(
      described(Schema.String, "A template's id, or its exact title in any case"),
    ),
    now: Schema.optional(
      described(
        Schema.String,
        "With template: the user's current date and time as an ISO string with its offset (2026-03-02T09:30:00-03:00), which {{date}} and {{time}} read as written; UTC when omitted",
      ),
    ),
  },
).annotate(Tool.Title, "Create note");

const ifMatch = Schema.optional(
  described(
    Schema.String,
    "The note's updated_at you based this on as scratchpad_get returned it, or as a change that itself passed `if_match` answered it (a change made without it may stand on text you haven't seen): refused if the note changed since, so another's edit isn't overwritten",
  ),
);

/** How many of the notes whose links a rename rewrote are named: any number may link to one. */
export const UPDATED_LINKS_SHOWN = 20;

const Append = change(
  "scratchpad_append",
  { destructive: false, idempotent: false, openWorld: false },
  `Append text to an existing note on a new line. Prefer this for logs, journals and running lists. [[Title]] links in the text are stored as [[id|Title]]. ${TELLS}`,
  { id, text: Schema.String, if_match: ifMatch },
).annotate(Tool.Title, "Append to note");

const Update = change(
  "scratchpad_update",
  { destructive: true, idempotent: true, openWorld: false },
  `Replace a note's title, body or tags, or move it under another page. Omitted fields are unchanged. \`body\` is the whole new text: to change a part, or a note you read only in part, use scratchpad_replace. [[Title]] links in a body are stored as [[id|Title]]. ${TELLS}`,
  {
    id,
    title: Schema.optional(Schema.String),
    body: Schema.optional(Schema.String),
    tags,
    parent_id: parentId,
    if_match: ifMatch,
    update_links: Schema.optional(
      described(
        Schema.Boolean,
        `After changing the title, rewrite [[Old title]] links in other live notes to the new title (unless another live note still has the old title). \`updated_links\` names the notes changed, at most ${UPDATED_LINKS_SHOWN}, and \`left_out\` says how many more`,
      ),
    ),
  },
).annotate(Tool.Title, "Update note");

const Replace = change(
  "scratchpad_replace",
  { destructive: true, idempotent: false, openWorld: false },
  `Change text inside a note's body without sending it whole: each edit replaces its exact old text (not a pattern) by new, in order, each on what the ones before left. All or none: if an old text isn't there, or is there more than once without replace_all, nothing changes and the error names the edit (edits[i]); add surrounding lines to old to make it unique. [[Title]] links in new are stored as [[id|Title]], which a later edit's old has to match. ${TELLS}`,
  {
    id,
    edits: Schema.Array(
      Schema.Struct({
        old: described(Schema.String, "The exact text to replace; not empty"),
        new: described(Schema.String, "What to put in its place; empty deletes it"),
        replace_all: Schema.optional(
          described(Schema.Boolean, "Replace every occurrence, not just the one"),
        ),
      }),
    ),
    if_match: ifMatch,
  },
).annotate(Tool.Title, "Replace text in note");

const History = read(
  "scratchpad_history",
  "List a note's revisions, newest first: who changed it and through what (`client`, `caller`, `model`, when known), when, and how many lines were added/removed. Use scratchpad_diff to see a change, scratchpad_revision to read one whole, or scratchpad_restore_revision to restore it.",
  { id, limit },
).annotate(Tool.Title, "Note history");

const PropertyHistory = read(
  "scratchpad_property_history",
  "How a property of a note changed over its revisions (a price, a status): one row each time it was set, changed or cleared, with `value` (null when cleared), `delta` (numbers, and money of one currency), `date`, `author` and the `revision` that did it. Saves that leave the value as it was add no row.",
  {
    id,
    name: described(Schema.String, "The property's name, without ':' (`rent` for `rent:brl2000`)"),
    date: Schema.optional(
      described(
        Schema.String,
        "A property that dates a change (`effective`); else the day it was saved",
      ),
    ),
    since: Schema.optional(
      described(Schema.String, "YYYY-MM-DD, or this-week, this-month, last-month, this-year"),
    ),
    until: Schema.optional(described(Schema.String, "As `since`; a range counts to its last day")),
    author: Schema.optional(
      described(Schema.String, "Only this author's changes (`schedule` for a recurring note's)"),
    ),
    order: Schema.optional(Schema.Literals(["desc", "asc"])),
    limit,
    tz: Schema.optional(
      described(Schema.String, "The IANA time zone days are read in; UTC without one"),
    ),
  },
).annotate(Tool.Title, "Property history");

const rev = described(Schema.Int, "Revision id (from scratchpad_history)");

const Revision = read(
  "scratchpad_revision",
  "Read one past revision of a note whole (its title, full body and tags as of that revision).",
  { id, rev },
).annotate(Tool.Title, "Read revision");

const RestoreRevision = change(
  "scratchpad_restore_revision",
  { destructive: true, idempotent: true, openWorld: false },
  `Restore a note's title, body and tags to an earlier revision (keeps its page and records a new revision; history is never erased). ${SAVED} Only do this when the user asks.`,
  { id, rev, if_match: ifMatch },
).annotate(Tool.Title, "Restore revision");

const Diff = read(
  "scratchpad_diff",
  "Show what changed in a note as a unified diff (plus title/tags changes). Defaults to the latest change. Pass `since` (e.g. the updated_at you last read) to see everything the user changed after that.",
  {
    id,
    since: Schema.optional(
      described(Schema.String, "ISO date-time; compare with the note as it was then"),
    ),
    from: Schema.optional(described(Schema.Int, "Revision id (from scratchpad_history)")),
    to: Schema.optional(described(Schema.Int, "Revision id; default the latest")),
  },
).annotate(Tool.Title, "Diff note");

const Activity = read(
  "scratchpad_activity",
  "List writes to the scratchpad (notes, views, shares, pins), newest first: who changed what, through what (`client`, `caller`, `model`, when known), when, and whether the user has reviewed it. They come as sessions: one author's writes from one client, caller and model with no gap over 30 minutes. `limit` and `offset` count writes, so the last session may go on past them.",
  {
    ...writerFilters,
    since: Schema.optional(
      described(Schema.String, "ISO date-time; entries at or after this time"),
    ),
    target: Schema.optional(described(Schema.String, "Only entries for this note or view id")),
    reviewed: Schema.optional(
      described(Schema.Boolean, "true for reviewed entries, false for unreviewed"),
    ),
    limit,
    offset: Schema.optional(
      described(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)), "Skip this many entries"),
    ),
  },
).annotate(Tool.Title, "Activity log");

const Delete = change(
  "scratchpad_delete",
  { destructive: true, idempotent: true, openWorld: false },
  `Delete a scratchpad note: it goes to the trash, with its history, where scratchpad_restore brings it back until the day scratchpad_trash gives. Check scratchpad_links first, since deleting a note leaves any links to it missing. Only do this when the user asks.`,
  { id, if_match: ifMatch },
).annotate(Tool.Title, "Delete note");

const Restore = change(
  "scratchpad_restore",
  { destructive: false, idempotent: true, openWorld: false },
  `Bring a deleted note back from the trash (scratchpad_trash lists it), as it was: history, pin and page. ${SAVED}`,
  { id },
).annotate(Tool.Title, "Restore note");

const Trash = bare(
  "scratchpad_trash",
  "Trash: the notes (by id) and views (by name) that were deleted and can still be brought back, each with when it goes for good.",
).annotate(Tool.Title, "Trash");

const Tags = bare(
  "scratchpad_tags",
  "List every tag in use across notes, with how many notes carry each.",
).annotate(Tool.Title, "List tags");

const Properties = bare(
  "scratchpad_properties",
  "List the properties in use across notes (tags `name:value`, such as `amount:brl-42.50` or `due:2026-12-20`): each name with its types (date, number, money, text), how many notes use it and its most used values. Use it to reuse an existing name and value before making a new one.",
).annotate(Tool.Title, "List properties");

const Pins = bare(
  "scratchpad_pins",
  "List the user's pinned notes, in the order they were pinned. Returns previews; use scratchpad_get for the full body.",
).annotate(Tool.Title, "Pinned notes");

const Pin = change(
  "scratchpad_pin",
  { destructive: false, idempotent: true, openWorld: false },
  "Pin a note to the user's home page. Only so many fit, and the refusal says how many. Doesn't change the note's updated_at or history. Only do this when the user asks.",
  { id },
).annotate(Tool.Title, "Pin note");

const Unpin = change(
  "scratchpad_unpin",
  { destructive: true, idempotent: true, openWorld: false },
  "Unpin a note from the user's home page. Only do this when the user asks.",
  { id },
).annotate(Tool.Title, "Unpin note");

const SharePreview = read(
  "scratchpad_share_preview",
  "Check a note's share link (if any) and which notes its embedded views show or it links to — what sharing with `embeds` or `links` would also make public — without sharing anything. `text_hidden` lists the notes a visitor would see no text of, because of how a block in them is written: scratchpad_docs with page `sharing` says what to check.",
  { id, tz },
).annotate(Tool.Title, "Preview share");

const Share = change(
  "scratchpad_share",
  { destructive: false, idempotent: true, openWorld: true },
  "Make a public, read-only link to a note (the same link if it has one): anyone holding it can read the note as it is now, without the token, but not its tags, author or history. Check scratchpad_share_preview first when using `embeds` or `links`. Only do this when the user asks, and give them the `url`. If `text_hidden` lists notes, tell them that a visitor sees none of the text of those: scratchpad_docs with page `sharing` says what to check.",
  {
    id,
    embeds: Schema.optional(
      described(
        Schema.Boolean,
        "Also share the notes its embedded views (pad-view blocks) show; otherwise a visitor sees those views only with the notes already shared",
      ),
    ),
    links: Schema.optional(
      described(
        Schema.Boolean,
        "Also share the notes it links to with [[…]]; otherwise only links to notes already shared can be followed",
      ),
    ),
    address: Schema.optional(
      described(
        Schema.Literals(SHARE_ADDRESSES),
        "`private` (a new link's default): hosts never see the secret. `standard`: chat apps show the note's title and first line, and hosts may log the link; only when the user asks for previews, or to keep an older link (`address: null`) as it is. The link stays the same; to make a standard one private, renew it",
      ),
    ),
    tz,
  },
).annotate(Tool.Title, "Share note");

const RenewShare = change(
  "scratchpad_renew_share",
  { destructive: true, idempotent: false, openWorld: true },
  "Give a note's link a new secret: the old link stops working at once, and whoever had it needs the new one. For a link that leaked, one to make private, or an older one (`address: null`), whose secret hosts may have logged. Only do this when the user asks.",
  {
    id,
    address: Schema.optional(
      described(
        Schema.Literals(SHARE_ADDRESSES),
        "The new link's address, as in scratchpad_share; without it, the one chosen for the old link, or private",
      ),
    ),
  },
).annotate(Tool.Title, "Renew share link");

const Unshare = change(
  "scratchpad_unshare",
  { destructive: true, idempotent: true, openWorld: true },
  "Revoke a note's link, and the links it brought in with `embeds` or `links`. Only do this when the user asks.",
  {
    id,
    only_along: Schema.optional(
      described(
        Schema.Boolean,
        "true: keep the note's own link, and revoke only those it brought in (`via` in scratchpad_shares). Left out, its own is revoked too",
      ),
    ),
  },
).annotate(Tool.Title, "Unshare note");

const Views = bare(
  "scratchpad_views",
  "The user's views: each a name, the query it runs (pass it to scratchpad_search) and the layout the app shows it in.",
).annotate(Tool.Title, "Saved views");

const viewQuery = described(
  Schema.String,
  "What goes in the search box: words plus `author:`, `#tag`, `#prefix:*`, `#a|#b`, `in:<page>` and `-` (exclude) operators",
);
const layoutText = `How the app shows it: ${LAYOUT_KEYS.join(", ")}`;
const sortKeys = TABLE_COLUMNS.map((c) => `'${c}'`).join(" | ");
const optionShapes =
  "A board's columns, which are also Sections' groups: `{ groupBy: { by: 'prefix', prefix: 'status:', columns: ['todo', 'doing', 'later', 'done'], hideNone: true } }` (or `by: 'tags', tags: [...]`, or `by: 'checklist'`; `hideNone` leaves out the column for notes in none). " +
  "Each group's rules, by its key: `{ groups: { doing: { limit: 2 }, done: { latest: 10 } } }` (a limit is shown when passed, never enforced; `latest` shows only that many, the latest updated). " +
  "A board's rows: `{ rowsBy: 'space' }`, one per Space. " +
  `A view's order in every layout, over every match: \`{ sort: { by: ${sortKeys} | 'due' | 'abs(amount)', desc: true } }\` (a column, a property, or the magnitude of a number or money; \`sort: null\` takes it away). ` +
  "A table's columns besides its properties: `{ tableColumns: ['updated'] }` (the title always shows; an empty list shows only it, leaving the option out shows all). " +
  "On a phone a table shows as a list, or with `{ tableNarrow: 'scroll' }` scrolls sideways and with 'stacked' stacks each row. " +
  "The properties every layout shows, in order (a table column each): `{ properties: ['date', 'amount'] }`. " +
  "Rules highlighting a property value, first match wins, skipping notes in a done group; `when` is a property comparison as in search, `tone` is 'danger', 'warning' or 'success', `label` is shown beside the value, optional `style` ('chip' default, or 'text') and `icon` ('calendar', 'clock', 'alert', 'check', 'flag'): `{ highlight: [{ when: 'due<today', tone: 'danger', label: 'overdue' }, { when: 'due<=3d', tone: 'warning', label: 'due soon' }] }`";
const viewOptions = (how: string) =>
  Schema.optional(
    described(
      Schema.Record(Schema.String, Schema.Unknown),
      `Its layouts' options${how}. ${optionShapes}`,
    ),
  );

const SaveView = change(
  "scratchpad_save_view",
  { destructive: false, idempotent: true, openWorld: false },
  "Save a search as a named view in the user's app. Only do this when the user asks. A name another view has (one in the trash too) is refused, never overwritten.",
  {
    name: described(Schema.String, "Unique, ignoring case"),
    query: viewQuery,
    layout: Schema.optional(
      described(Schema.Literals(LAYOUT_KEYS), `${layoutText}; default: each device's own choice`),
    ),
    options: viewOptions(""),
  },
).annotate(Tool.Title, "Save view");

const viewName = described(Schema.String, "The view's name, as scratchpad_views lists it");

const UpdateView = change(
  "scratchpad_update_view",
  { destructive: true, idempotent: true, openWorld: false },
  "Change a saved view, by its name: rename it, or change its query, layout or layout options. Only what is given changes. Only do this when the user asks.",
  {
    name: viewName,
    new_name: Schema.optional(
      described(Schema.String, "Rename it; a name another view has is refused"),
    ),
    query: Schema.optional(viewQuery),
    layout: Schema.optional(
      described(
        Schema.NullOr(Schema.Literals(LAYOUT_KEYS)),
        `${layoutText}; null leaves it to each device`,
      ),
    ),
    options: viewOptions(
      ", as a JSON merge patch (RFC 7396) of the view's: only what changes, null removes a key. A `groupBy` that names its `by` replaces the view's whole; one without it (`{ groupBy: { hideNone: true } }`) merges",
    ),
  },
).annotate(Tool.Title, "Update view");

const DuplicateView = change(
  "scratchpad_duplicate_view",
  { destructive: false, idempotent: false, openWorld: false },
  "Save a view again, by its name: the same search, layout and options under another name. Only do this when the user asks.",
  {
    name: viewName,
    new_name: Schema.optional(
      described(
        Schema.String,
        'The copy\'s name; default: the first free "<name> copy". A name another view has is refused',
      ),
    ),
  },
).annotate(Tool.Title, "Duplicate view");

const DeleteView = change(
  "scratchpad_delete_view",
  { destructive: true, idempotent: true, openWorld: false },
  "Delete a saved view: it goes to the trash, where scratchpad_restore_view brings it back until the day scratchpad_trash gives, and keeps its name there; the notes it shows stay. Only do this when the user asks.",
  { name: viewName },
).annotate(Tool.Title, "Delete view");

const RestoreView = change(
  "scratchpad_restore_view",
  { destructive: false, idempotent: true, openWorld: false },
  "Bring a deleted view back from the trash, by its name, as it was.",
  { name: described(Schema.String, "The view's name, as scratchpad_trash lists it") },
).annotate(Tool.Title, "Restore view");

const Components = read(
  "scratchpad_components",
  `The components a note body can embed: ${COMPONENT_NAMES.join(", ")}. Without \`name\`, what each is for; with it, that one's TOML rules, fields and examples. Read a component's before writing its block.`,
  {
    name: Schema.optional(described(Schema.String, "The component to read, such as `pad-view`")),
  },
).annotate(Tool.Title, "Components");

const Docs = read(
  "scratchpad_docs",
  "How to use the scratchpad: its features, search operators, special tags, components and guides. Without `page`, lists the documentation pages (those holding every word of `query`); with it, answers that page, how to write it by hand first.",
  {
    query: Schema.optional(described(Schema.String, "Words to find pages by")),
    page: Schema.optional(described(Schema.String, "The name of the page to read, as listed")),
    lang: Schema.optional(described(Schema.Literals(DOCS_LANGS), "Default en")),
  },
).annotate(Tool.Title, "Documentation");

const Try = read(
  "scratchpad_try",
  `Try a component block, a formula or a search on sample notes before writing it in a real one: nothing is stored, and the user's notes are neither read nor changed. Answers what the text's blocks show (\`note\`), which samples the search finds (\`found\`), and everything wrong with the blocks (\`problems\`, each with its line, what is accepted and the nearest name). At most ${PLAYGROUND_LIMITS.notes} notes, ${PLAYGROUND_LIMITS.components} components and ${PLAYGROUND_LIMITS.characters} characters.`,
  {
    body: Schema.optional(
      described(Schema.String, "A note's text, with its component blocks in their fences"),
    ),
    query: Schema.optional(described(Schema.String, "A search to run on its own")),
    notes: Schema.optional(
      described(
        Schema.Array(
          Schema.Struct({
            title: Schema.String,
            tags: Schema.optional(Schema.Array(Schema.String)),
            body: Schema.optional(Schema.String),
            parent: Schema.optional(
              described(Schema.String, "The title of a note before it, to put it under"),
            ),
          }),
        ),
        "The sample notes. A title that comes again is the same note, changed a month later",
      ),
    ),
    today: Schema.optional(
      described(Schema.String, "Run as if it were this day (`2026-12-31`), to try `#due<today`"),
    ),
    tz: Schema.optional(
      described(Schema.String, "The IANA time zone relative dates are read in; UTC without one"),
    ),
  },
).annotate(Tool.Title, "Try on sample notes");

const SubmitForm = change(
  "scratchpad_submit_form",
  { destructive: false, idempotent: false, openWorld: false },
  "Fill in a note's `pad-form` block: each submission becomes a new note under the form's page, its number, money, date, choice and email answers as property tags and its text and long answers in the body (see scratchpad_components for pad-form). Answers is a map of field name to text; a wrong answer is answered as { ok: false, errors: [{ field, message }] } and nothing is created, otherwise { ok: true, note }, with the new note's id, title and `updated_at`.",
  {
    note: described(Schema.String, "The id of the note holding the form"),
    answers: described(
      Schema.Record(Schema.String, Schema.String),
      "Field name to answer, e.g. { description: 'Lunch', amount: 'brl-42.50', category: 'food' }; money without a currency needs the field's own",
    ),
    form: Schema.optional(
      described(Schema.Number, "Which form of the note, from 1 (the first without it)"),
    ),
    tz,
  },
).annotate(Tool.Title, "Submit form");

const Spaces = bare(
  "scratchpad_spaces",
  "List the user's Spaces (non-deleted notes tagged kind:space), pinned first then most recent activity across each space and its descendants, with description, descendant note_count, last_activity_at and optional checklist progress.",
).annotate(Tool.Title, "Spaces");

const Templates = bare(
  "scratchpad_templates",
  "List the user's templates (non-deleted notes tagged kind:template), pinned first then by title, each with id, title, body and tags. Make a note from one with scratchpad_create's `template`.",
).annotate(Tool.Title, "Templates");

const Onboarding = bare(
  "scratchpad_onboarding",
  "How far a new user is in learning the scratchpad: the steps of their checklist (tick a task, edit a note, add a tag, follow a link, search), which are `done`, whether they closed it (`dismissed`), and the starter notes to try them in. Only the user's own use finishes a step, never yours.",
).annotate(Tool.Title, "First steps");

const StarterNotes = change(
  "scratchpad_starter_notes",
  { destructive: false, idempotent: true, openWorld: false },
  "Add the starter notes: a Space of short notes a new user tries the scratchpad in. Those already there stay as they are, and the answer says which were `created`. Only do this when the user asks.",
  { lang: Schema.optional(described(Schema.Literals(DOCS_LANGS), "Default en")) },
).annotate(Tool.Title, "Starter notes");

const Recurring = bare(
  "scratchpad_recurring",
  "List the user's recurring notes: templates (kind:template) tagged every:<cycle> and next:YYYY-MM-DD, each with id, title, cycle, next, until, tz, the target page, whether it runs, and its problems when it makes no notes. The server makes each note when its `next` has come and moves `next` on. To create or change a schedule, write those tags on a template with scratchpad_create or scratchpad_update; `pad recurring run` and `pad recurring skip` do the rest.",
).annotate(Tool.Title, "Recurring notes");

const Shares = bare(
  "scratchpad_shares",
  "The notes shared by public link: each one's title, `url` and, for a note shared with another's embedded views, `via` (that note's id).",
).annotate(Tool.Title, "Shared notes");

/** Everything about notes and views: what every MCP client gets, over stdio or HTTP. */
export const Notes = Toolkit.make(
  Search,
  Count,
  Totals,
  Get,
  Links,
  Files,
  Create,
  Append,
  Update,
  Replace,
  History,
  PropertyHistory,
  Revision,
  RestoreRevision,
  Diff,
  Activity,
  Delete,
  Restore,
  Trash,
  Tags,
  Properties,
  Components,
  Docs,
  Try,
  SubmitForm,
  Spaces,
  Templates,
  Recurring,
  Onboarding,
  StarterNotes,
  Pins,
  Pin,
  Unpin,
  Views,
  SaveView,
  UpdateView,
  DuplicateView,
  DeleteView,
  RestoreView,
  SharePreview,
  Share,
  RenewShare,
  Unshare,
  Shares,
);
