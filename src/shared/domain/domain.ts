import * as Schema from "effect/Schema";

import { ACTIVITY_ACTIONS } from "@/modules/activity/domain/activity";
// The shapes the API speaks, as Effect Schemas: the server decodes requests and rows with them, and
// every client (the PWA included, type-only) shares the types derived from them.
import type { ChartKind } from "@/modules/blocks/domain/chart";
import type { FormulaResult, TotalsAnswer } from "@/modules/formulas/domain/formula";
import { LEGACY_KINDS } from "@/modules/notes/domain/reference";
import type { ShareAddress } from "@/modules/sharing/domain/share-address";
import {
  HIGHLIGHT_ICONS,
  HIGHLIGHT_STYLES,
  HIGHLIGHT_TONES,
  type Layout,
  ROWS_BY,
  TABLE_COLUMNS,
  TABLE_NARROW,
} from "@/modules/views/domain/layouts";

import { NOTE_ID } from "./ids";
import type { Problem } from "./problems";

/** Retired: what an older client may still send, read as the `reference` tag. */
export const LegacyKind = Schema.Literals(LEGACY_KINDS);
export type LegacyKind = typeof LegacyKind.Type;

export const NoteId = Schema.String.pipe(Schema.check(Schema.isPattern(NOTE_ID)));

export const Progress = Schema.Struct({ done: Schema.Finite, total: Schema.Finite });
export type Progress = typeof Progress.Type;

const Tags = Schema.mutable(Schema.Array(Schema.String));

/** Where a write came from (access/domain/author.ts Origin): for a note, the one that created it. */
const OriginFields = {
  client: Schema.NullOr(Schema.String),
  caller: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
};

export const Note = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  body: Schema.String,
  tags: Tags,
  /** Who created it. */
  author: Schema.String,
  ...OriginFields,
  created_at: Schema.String,
  updated_at: Schema.String,
  /** Derived from the body's checkboxes on every read, never stored. */
  progress: Progress,
  /** The page it is under; null at the top. Its place, not its content: not in its history. */
  parent_id: Schema.NullOr(Schema.String),
  /** How many notes are under it, counted on every read. */
  subpages: Schema.Finite,
  /**
   * Its Space: the nearest note tagged `space` from it up through its pages, itself included;
   * null in none. Read on every read, like `subpages`, so moving a page moves what is under it.
   */
  space_id: Schema.NullOr(Schema.String),
});
export type Note = typeof Note.Type;

export const NoteInput = Schema.Struct({
  /** Create only: a client-chosen id (see shared/domain/ids.ts), so a note made offline keeps it. */
  id: Schema.optionalKey(NoteId),
  title: Schema.optionalKey(Schema.String),
  body: Schema.optionalKey(Schema.String),
  tags: Schema.optionalKey(Tags),
  /** The page to put it under; null moves it to the top. Not itself, nor a page under it. */
  parent_id: Schema.optionalKey(Schema.NullOr(NoteId)),
});
export type NoteInput = typeof NoteInput.Type;

/** One note as the API answers it, read or just saved: with what is wrong in it, saved all the same. */
export type AnsweredNote = Note & { problems: Problem[] };

/** What `POST /api/notes` takes: a note's fields, or a template to make one from. */
export const NewNote = Schema.Struct({
  ...NoteInput.fields,
  /**
   * A `kind:template` note's id or exact title (any case). The note is made from it, with
   * `title`, `body` and `tags` given here replacing or joining the template's own.
   */
  template: Schema.optionalKey(Schema.String),
  /** With `template`: the caller's clock as an ISO string, for `{{date}}` and `{{time}}`. */
  now: Schema.optionalKey(Schema.String),
});
export type NewNote = typeof NewNote.Type;

/**
 * A note's content as of `updated_at`. Saves by one author from one place close together are one
 * revision, so an autosaving editor records an editing session rather than every pause in typing.
 */
export const Revision = Schema.Struct({
  id: Schema.Finite,
  note_id: Schema.String,
  title: Schema.String,
  tags: Tags,
  /** Who made the change, unlike the note's author, who created it. */
  author: Schema.String,
  ...OriginFields,
  updated_at: Schema.String,
  /** Lines added and removed since the previous revision. */
  added: Schema.Finite,
  removed: Schema.Finite,
});
export type Revision = typeof Revision.Type;

export const FullRevision = Schema.Struct({ ...Revision.fields, body: Schema.String });
export type FullRevision = typeof FullRevision.Type;

export const withoutBody = (full: FullRevision): Revision => {
  const { body: _, ...revision } = full;
  return revision;
};

/**
 * A view's order (`options.sort`): a column of the table, a property or `abs(<property>)` (the
 * magnitude of a number or money), and whether it runs backwards.
 */
export const SortOption = Schema.Struct({
  by: Schema.String.pipe(
    Schema.check(Schema.isPattern(/^(?:abs\([^-():\s][^():]*\)|[^-():\s][^():]*)$/)),
  ),
  desc: Schema.optionalKey(Schema.Boolean),
});

/** Each shape of a board's grouping (`options.groupBy`, views/domain/layouts.ts GroupBy), by its `by`. */
export const GROUP_BY_SHAPES = [
  Schema.Struct({
    by: Schema.Literal("prefix"),
    prefix: Schema.NonEmptyString,
    columns: Schema.optionalKey(Schema.Array(Schema.String)),
    hideNone: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({
    by: Schema.Literal("tags"),
    tags: Schema.Array(Schema.String),
    hideNone: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({ by: Schema.Literal("checklist") }),
  Schema.Struct({
    by: Schema.Literal("month"),
    property: Schema.NonEmptyString,
    hideNone: Schema.optionalKey(Schema.Boolean),
  }),
] as const;

const Count = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1)));

/** A group's rules (`options.groups[<group>]`, views/domain/layouts.ts GroupRules). */
export const GroupRulesOption = Schema.Struct({
  limit: Schema.optionalKey(Count),
  latest: Schema.optionalKey(Count),
});

// One schema per option, so a layout that shares an option shares its meaning (layouts.test.ts).
const groupBy = Schema.optionalKey(Schema.Union(GROUP_BY_SHAPES));
const groups = Schema.optionalKey(Schema.Record(Schema.String, GroupRulesOption));
// What every layout showing notes shares (since layouts v4): the properties it shows, in order,
// and the rules highlighting a value (views/domain/layouts.ts HighlightRule).
const properties = Schema.optionalKey(Schema.Array(Schema.String));
export const HighlightRuleOption = Schema.Struct({
  when: Schema.NonEmptyString,
  on: Schema.optionalKey(Schema.NonEmptyString),
  tone: Schema.Literals(HIGHLIGHT_TONES),
  label: Schema.NonEmptyString,
  style: Schema.optionalKey(Schema.Literals(HIGHLIGHT_STYLES)),
  icon: Schema.optionalKey(Schema.Literals(HIGHLIGHT_ICONS)),
});
const highlight = Schema.optionalKey(Schema.Array(HighlightRuleOption));
// The totals a view shows, each `Name = formula` (formulas/domain/formula.ts), since layouts v5.
const totals = Schema.optionalKey(Schema.Array(Schema.NonEmptyString));
// The formulas computed for each of a view's notes (`name = expression`), since layouts v7.
const formulas = Schema.optionalKey(Schema.Array(Schema.NonEmptyString));
// Every layout that shows notes.
const sort = Schema.optionalKey(SortOption);
const display = { properties, highlight, totals, formulas, sort };

/**
 * The options each layout (views/domain/layouts.ts) understands, all optional. They share one object on
 * a view, so a view keeps a layout's options while it shows another; an option's name therefore
 * means the same thing in every layout that declares it.
 */
export const LAYOUT_OPTIONS = {
  list: { ...display },
  grid: { ...display },
  table: {
    tableColumns: Schema.optionalKey(Schema.Array(Schema.Literals(TABLE_COLUMNS))),
    tableNarrow: Schema.optionalKey(Schema.Literals(TABLE_NARROW)),
    ...display,
  },
  board: {
    groupBy,
    groups,
    rowsBy: Schema.optionalKey(Schema.Literals(ROWS_BY)),
    ...display,
  },
  sections: { groupBy, groups, ...display },
  pages: { sort },
} satisfies Record<Layout, Schema.Struct.Fields>;

/**
 * A view's options as far as this version knows them. Only checks: options it doesn't know (a
 * newer layout's, or a newer option) are kept as they came, never stripped.
 */
export const KnownViewOptions = Schema.Struct({
  ...LAYOUT_OPTIONS.list,
  ...LAYOUT_OPTIONS.grid,
  ...LAYOUT_OPTIONS.table,
  ...LAYOUT_OPTIONS.board,
  ...LAYOUT_OPTIONS.sections,
  ...LAYOUT_OPTIONS.pages,
});
export type KnownViewOptions = typeof KnownViewOptions.Type;

const ViewOptions = Schema.Record(Schema.String, Schema.Unknown);

/**
 * A named search and how to show it: `query` is what goes in the search box, operators included
 * (search/domain/query.ts). `layout` is null when the view leaves it to the device's preference, and a
 * string rather than a known layout because a newer app may have chosen one this version lacks.
 */
export const View = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  query: Schema.String,
  layout: Schema.NullOr(Schema.String),
  options: ViewOptions,
  created_at: Schema.String,
});
export type View = typeof View.Type;

/** One view as the API answers it when it is saved: with what is wrong with its search. */
export type AnsweredView = View & { problems: Problem[] };

/** `PATCH /api/views/:id`: omitted fields are unchanged; `options` is a JSON Merge Patch. */
export type ViewPatch = {
  name?: string;
  query?: string;
  layout?: Layout | null;
  options?: Record<string, unknown>;
};

/** `POST /api/views`: a name and a query, and optionally how to show it. */
export type NewView = ViewPatch & { name: string; query: string };

export type Tag = { tag: string; count: number };

/** A top-level area (any live note tagged `kind:space`) summarized for Home, CLI and MCP. */
export const Space = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  description: Schema.String,
  pinned: Schema.Boolean,
  tags: Tags,
  note_count: Schema.Finite,
  last_activity_at: Schema.String,
  checklist: Schema.NullOr(Progress),
});
export type Space = typeof Space.Type;

/** A note tagged `kind:template`, to make new notes from. */
export const Template = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  body: Schema.String,
  tags: Tags,
  updated_at: Schema.String,
});
export type Template = typeof Template.Type;

/**
 * A recurring note, as `GET /api/recurring` lists it: a template whose `every:` cycle and `next:`
 * day make a note when due (notes/storage/recurring.ts).
 */
export type RecurringRule = {
  id: string;
  title: string;
  /** Null, as `next`, when it can't be read or isn't there. */
  cycle: string | null;
  next: string | null;
  until: string | null;
  tz: string | null;
  /** The page notes are made under; null at the top, or when `into:` doesn't name one live page. */
  target: { id: string; title: string } | null;
  /** Whether its notes are made; `problems` says why not. */
  runs: boolean;
  problems: Problem[];
};

/** The note a `[[link]]` names. */
export type LinkedNote = { id: string; title: string };

/**
 * `GET /api/notes/:id/links`: a link in the body as written (notes/domain/links.ts), and the note it
 * names, or null when no note has that id or title.
 */
export type ResolvedLink = { target: string; text: string; note: LinkedNote | null };

export type ChangedField = "title" | "tags";
/** A field's value before and after; `from` is null for the first revision. */
export type FieldChange<F extends ChangedField> = {
  from: FullRevision[F] | null;
  to: FullRevision[F];
};

/** `GET /api/notes/:id/diff`: `from` null means compared with an empty note. */
export type NoteDiff = {
  note_id: string;
  from: Revision | null;
  to: Revision;
  changes: { [F in ChangedField]?: FieldChange<F> };
  diff: string;
};

/**
 * A note readable by anyone holding its link (`path`, or `url` on the server's public origin).
 * `via` is the note whose share brought this one in with it (its embedded views showed it): revoking
 * that share revokes this one too. Null for a note shared on its own.
 */
export type Share = {
  note_id: string;
  title: string;
  token: string;
  path: string;
  url: string;
  /** Null for a link made before there was a choice: its secret is in the path, with no preview. */
  address: ShareAddress | null;
  created_at: string;
  via: string | null;
};

/** What `POST /api/notes/:id/share` may be asked, besides the link. */
export type ShareInput = {
  embeds?: boolean | undefined;
  links?: boolean | undefined;
  address?: ShareAddress | undefined;
};

/**
 * `POST /api/notes/:id/share`: the note's share, and, if asked, those of the notes its embedded
 * views show and the notes it links to.
 */
export type ShareResult = {
  share: Share;
  embedded: Share[];
  linked: Share[];
  /** Those of these notes that a visitor gets no text of, since a block can't be taken out safely. */
  text_hidden: NamedNote[];
};

/** A note, as what is said of it names it. */
export type NamedNote = { id: string; title: string };

/** A note sharing would bring along, and whether it is shared already. */
export type ShareCandidate = { id: string; title: string; shared: boolean };

/** `GET /api/notes/:id/share`: its share, if any, and the notes its views show and it links to. */
export type SharePreview = {
  share: Share | null;
  embedded: ShareCandidate[];
  linked: ShareCandidate[];
  /** Of the note and those above, the ones a visitor would get no text of. */
  text_hidden: NamedNote[];
};

/**
 * A note an embedded view shows on a shared note's page, as its layout needs it: no id, author or
 * history; `path` is its own page.
 */
export type SharedListedNote = Pick<Note, "title" | "body" | "tags" | "progress" | "updated_at"> & {
  path: string;
  /** What the view's formulas make of it, by name: the visitor sees values, never the formulas. */
  computed?: Record<string, FormulaResult>;
};

/** One time a property was set, changed or cleared (properties/domain/property-history.ts). */
export type PropertyChange = {
  /** The revision that made it (`GET /api/notes/{id}/revisions/{rev}`). */
  revision: number;
  /** The property's value from then on; null when it was cleared. */
  value: string | null;
  /** The change from the value before, for numbers and money of one currency; else null. */
  delta: string | null;
  /** `YYYY-MM-DD`. */
  date: string;
  author: string;
};

/**
 * `GET /api/shared/note`, what a visitor sees: the note as it is now, without its tags, author or
 * history. Each component block of its body is replaced by a placeholder (blocks/domain/shared-placeholders.ts)
 * naming what the server resolved for it by `ref`, so no search, formula or tag name of the owner's
 * is sent. An embedded view carries its layout and its options (its view's under the block's) and
 * lists only the notes it shows that are shared themselves, each with only the tags that view
 * displays (its grouping, properties, sort and highlight rules) so a board can sort them into
 * columns; `links` holds only the `[[targets]]` that name a shared note, each with its page: a
 * visitor can't tell a note that isn't shared from one that doesn't exist. `files` are those its
 * body mentions, each read at `GET /api/shared/files/{id}` with the same secret.
 */
export type SharedNote = {
  title: string;
  body: string;
  updated_at: string;
  embeds: {
    ref: number;
    /** The block's layout, else its view's; null when neither chose one. */
    layout: string | null;
    /** The layout options (LAYOUT_OPTIONS) the view shows with, the block's over its view's; its totals' formulas are left out. */
    options: Record<string, unknown>;
    notes: SharedListedNote[];
    /** The block's totals (or its view's) over the shared notes its search finds; null when it shows none. */
    totals?: TotalsAnswer | null;
  }[];
  /** The `pad-total` cards, over shared notes only. */
  totals?: { ref: number; label: string | null; answer: TotalsAnswer | null }[];
  /** The `pad-progress` goals: the current value, the target and their percentage, over shared notes only. */
  progress?: { ref: number; label: string; unit?: string; answer: TotalsAnswer | null }[];
  /**
   * The `pad-history` tables: a shared note's values, without authors or revisions. `rows` is null
   * when the note it names isn't shared or isn't there, which a visitor can't tell apart.
   */
  histories?: {
    ref: number;
    label: string | null;
    rows: Pick<PropertyChange, "value" | "delta" | "date">[] | null;
  }[];
  /**
   * The `pad-chart` components: a total's groups over shared notes (`answer`), or a shared note's
   * dated values (`rows`, newest first). Null when there is nothing a visitor may see.
   */
  charts?: ({ ref: number; kind: ChartKind; label: string | null } & (
    | { answer: TotalsAnswer | null; rows?: never }
    | { rows: { value: string | null; date: string }[] | null; answer?: never }
  ))[];
  /** Counts for `pad-stat` components (including those in `pad-row`), counting shared notes only. */
  stats: { ref: number; label: string; count: number }[];
  files: { id: string; name: string; type: string; bytes: number }[];
  links: { target: string; path: string }[];
};

export const ActivityAction = Schema.Literals(ACTIVITY_ACTIONS);

export const ViewSnapshot = Schema.Struct({
  name: Schema.String,
  query: Schema.String,
  layout: Schema.NullOr(Schema.String),
  options: ViewOptions,
});

export const ActivityDetail = Schema.Struct({
  revision_id: Schema.optionalKey(Schema.Finite),
  previous_parent_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  previous: Schema.optionalKey(ViewSnapshot),
  via: Schema.optionalKey(Schema.String),
  renewed: Schema.optionalKey(Schema.Boolean),
  address: Schema.optionalKey(Schema.Literal("standard")),
});

export const ActivityEntry = Schema.Struct({
  id: Schema.Finite,
  created_at: Schema.String,
  author: Schema.String,
  ...OriginFields,
  action: ActivityAction,
  target: Schema.String,
  title: Schema.NullOr(Schema.String),
  detail: Schema.NullOr(ActivityDetail),
  reviewed_at: Schema.NullOr(Schema.String),
});

/** A note a list answers with, and the values its `formula=` parameters computed for it. */
export type ListedNote = Note & { computed?: Record<string, FormulaResult> };
