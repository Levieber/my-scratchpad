import { PASSWORD_MAX, PASSWORD_MIN } from "@/modules/access/domain/users";
import { ACTIVITY_ACTIONS, REVERT_REASONS } from "@/modules/activity/domain/activity";
import { CHART_KINDS } from "@/modules/blocks/domain/chart";
import { COMPONENT_NAMES } from "@/modules/blocks/domain/components";
import { DIALECT } from "@/modules/blocks/domain/markdown";
import { ARCHIVE_FORMAT, ARCHIVE_VERSION } from "@/modules/data/domain/archive";
import { IMPORT_PARTS } from "@/modules/data/domain/import-parts";
import { DOCS_GROUPS, DOCS_LANGS } from "@/modules/docs/domain/docs";
import { ONBOARDING_STEPS, REPORTED_STEPS, STARTER_NAMES } from "@/modules/docs/domain/onboarding";
import { PLAYGROUND_LIMITS } from "@/modules/docs/domain/playground";
import { MAX_PINS } from "@/modules/notes/domain/pins";
import { LEGACY_KINDS, REFERENCE_TAG } from "@/modules/notes/domain/reference";
import { SPACE_TAG } from "@/modules/notes/domain/spaces";
import { TEMPLATE_TAG } from "@/modules/notes/domain/templates";
import { TRASH_DAYS } from "@/modules/notes/domain/trash";
import { NOTE_FILTERS, WRITER_FILTERS } from "@/modules/search/domain/search-filters";
import {
  HIGHLIGHT_ICONS,
  HIGHLIGHT_STYLES,
  HIGHLIGHT_TONES,
  LAYOUT_KEYS,
  LAYOUTS_VERSION,
  ROWS_BY,
  TABLE_COLUMNS,
  TABLE_NARROW,
} from "@/modules/views/domain/layouts";
import * as domain from "@/shared/domain/domain";
import { ERROR_CODES } from "@/shared/domain/errors";
import { NOTE_ID, SHARE_TOKEN } from "@/shared/domain/ids";
import { PROBLEMS } from "@/shared/domain/problems";
import { RULES } from "@/shared/domain/rules";
import { VERSION } from "@/shared/domain/version";

import { objectOf, queryParams } from "./from-domain";

// An archive still carries it, derived from the tag, so an older reader imports a reference as one.
const archiveKind = {
  type: "string",
  enum: LEGACY_KINDS,
  description: `Written for older readers: \`reference\` when the tags hold \`${REFERENCE_TAG}\`. On import, \`reference\` adds the tag and \`note\` says nothing`,
};

// The API contract. Every client (PWA, CLI, MCP, curl, other agents) goes through these endpoints.
const WHO_SAYS =
  "(the signed-in person or app; with the server's own token, the request's X-Pad-Author)";
/** Where a write came from, on everything that says who made it. */
const origin = {
  client: {
    type: ["string", "null"],
    description:
      "The client it was written through: `pwa`, `pad`, `mcp` or a connected app's name; null when not said, or written before it was recorded",
  },
  caller: {
    type: ["string", "null"],
    description: "The program that drove the client, such as `claude-code`; null for the person",
  },
  model: {
    type: ["string", "null"],
    description:
      "The AI model that wrote, such as `claude-opus-5-5`, as the request said in `X-Pad-Model`: a claim no credential vouches for; null when not said, and for a signed-in browser",
  },
};
/** What an app's writes are recorded as, bound to its sign-in. */
const attribution = {
  author: { type: "string", description: "Who its writes are by" },
  caller: { type: ["string", "null"], description: "The program its writes name; null for none" },
  allowed_clients: {
    type: "array",
    items: { type: "string" },
    description:
      "The clients its writes may come through: one is what they all say; of several, each request names one in `X-Pad-Client`",
  },
};

const Problem = {
  type: "object",
  description: "Something wrong in what was accepted all the same",
  required: ["code", "message"],
  properties: {
    code: {
      type: "string",
      enum: Object.keys(PROBLEMS),
      description: Object.entries(PROBLEMS)
        .map(([code, meaning]) => `\`${code}\`: ${meaning}`)
        .join(". "),
    },
    message: { type: "string", description: "The whole of it, in English" },
    component: { type: "string", description: "The block's name, as written" },
    line: { type: "integer", description: "In the text, from 1" },
    position: { type: "integer", description: "In a search, the character it starts at, from 1" },
    field: {
      type: "string",
      description:
        "The field, or the property of a schedule; as a path when it is inside another (`highlight[0].tone`)",
    },
    item: { type: "integer", description: "The component's place in its `pad-row`, from 1" },
    accepted: {
      type: "array",
      items: { type: "string" },
      description: "What would be accepted, when it is a known set",
    },
    suggestion: { type: "string", description: "The accepted one nearest to what was written" },
  },
};

const Note = objectOf(domain.Note, {
  id: { type: "string" },
  title: { type: "string" },
  body: { type: "string", description: DIALECT },
  tags: { type: "array", items: { type: "string" } },
  author: {
    type: "string",
    description: `Who created it: 'human', 'claude', … ${WHO_SAYS}`,
  },
  ...origin,
  created_at: { type: "string", format: "date-time" },
  updated_at: { type: "string", format: "date-time" },
  progress: {
    type: "object",
    description: "Markdown checkboxes (`- [ ]`, `- [x]`) in the body, outside code fences",
    required: ["done", "total"],
    properties: { done: { type: "integer" }, total: { type: "integer" } },
    readOnly: true,
  },
  parent_id: {
    type: ["string", "null"],
    description:
      "The page it is under; null at the top. Its place, not its content: moving it changes updated_at but adds no revision",
  },
  subpages: { type: "integer", description: "How many notes are under it", readOnly: true },
  space_id: {
    type: ["string", "null"],
    description: `Its Space: the nearest note tagged \`${SPACE_TAG}\` from it up through its pages, itself included; null in none`,
    readOnly: true,
  },
});

const AnsweredView = {
  description:
    "One view, just saved, and what is wrong with its search. A mistake never refuses a save",
  allOf: [{ $ref: "#/components/schemas/View" }],
  type: "object",
  required: ["problems"],
  properties: {
    problems: {
      type: "array",
      items: { $ref: "#/components/schemas/Problem" },
      readOnly: true,
    },
  },
};

const AnsweredNote = {
  description:
    "One note, read or just saved, and what is wrong in its component blocks and its schedule. A mistake never refuses a save",
  allOf: [{ $ref: "#/components/schemas/Note" }],
  type: "object",
  required: ["problems"],
  properties: {
    problems: {
      type: "array",
      items: { $ref: "#/components/schemas/Problem" },
      readOnly: true,
    },
  },
};

const NewNote = {
  allOf: [{ $ref: "#/components/schemas/NoteInput" }],
  type: "object",
  properties: {
    template: {
      type: "string",
      description: `the id, or the exact title in any case, of a note tagged \`${TEMPLATE_TAG}\`. The note is made from it: its title, body and tags (without \`${TEMPLATE_TAG}\`), with {{date}}, {{time}}, {{datetime}} and {{title}} filled in; a title or body given here replaces the template's, tags given here join its tags. 404 templateNotFound when no live template has it`,
    },
    now: {
      type: "string",
      description:
        "With template: the caller's clock as an ISO 8601 date and time (2026-03-02T09:30:00-03:00), which {{date}} and {{time}} read as written. Defaults to the server's UTC time",
    },
  },
};

const NoteInput = objectOf(domain.NoteInput, {
  id: {
    type: "string",
    pattern: NOTE_ID.source,
    description:
      "Create only: choose the id yourself (e.g. a note written offline), which makes the create safe to retry: a second POST answers 409 noteExists",
  },
  title: { type: "string", description: "Defaults to the first line of body" },
  body: { type: "string" },
  tags: { type: "array", items: { type: "string" } },
  parent_id: {
    type: ["string", "null"],
    description:
      "The page to put it under; null moves it to the top. 400 invalidParent if that note doesn't exist, or is this one or a page under it",
  },
});

const Revision = {
  ...objectOf(domain.Revision, {
    id: { type: "integer" },
    note_id: { type: "string" },
    title: { type: "string" },
    tags: {
      type: "array",
      items: { type: "string" },
      description: `A revision from before kinds were retired reads its \`reference\` kind as the tag \`${REFERENCE_TAG}\``,
    },
    author: { type: "string", description: `Who made this change ${WHO_SAYS}` },
    ...origin,
    updated_at: { type: "string", format: "date-time" },
    added: { type: "integer", description: "Lines added since the previous revision" },
    removed: { type: "integer", description: "Lines removed since the previous revision" },
  }),
  description:
    "A note's content as of updated_at. Saves by one author from one client, caller and model within 5 minutes are one revision, except one that goes back to an earlier revision, which is its own.",
};

const FullRevision = {
  allOf: [
    { $ref: "#/components/schemas/Revision" },
    { type: "object", required: ["body"], properties: { body: { type: "string" } } },
  ],
};

const ResolvedLink = {
  type: "object",
  required: ["target", "text", "note"],
  properties: {
    target: {
      type: "string",
      description: "What the link names: `[[target]]` or `[[target|text]]`",
    },
    text: { type: "string", description: "What it reads as: its `|text`, else its target" },
    note: {
      oneOf: [
        {
          type: "object",
          required: ["id", "title"],
          properties: { id: { type: "string" }, title: { type: "string" } },
        },
        { type: "null" },
      ],
      description:
        "The note it names, or null when none has that id or title (following it in the app starts one)",
    },
  },
};

const fieldChange = { type: "object", properties: { from: {}, to: {} } };

const Diff = {
  type: "object",
  required: ["note_id", "from", "to", "changes", "diff"],
  properties: {
    note_id: { type: "string" },
    from: {
      oneOf: [{ $ref: "#/components/schemas/Revision" }, { type: "null" }],
      description: "null: compared with an empty note (the diff shows the whole body as added)",
    },
    to: { $ref: "#/components/schemas/Revision" },
    changes: {
      type: "object",
      description: "Fields other than the body that differ",
      properties: { title: fieldChange, tags: fieldChange },
    },
    diff: { type: "string", description: "The body as a unified diff; empty when unchanged" },
  },
};

const layout = {
  type: ["string", "null"],
  enum: [...LAYOUT_KEYS, null],
  description: `How the app shows the view's notes (layouts v${LAYOUTS_VERSION}); null leaves it to each device's preference. Read any other string as a layout from a newer server: show it as the list`,
};

const viewOptions = {
  ...objectOf(domain.KnownViewOptions, {
    sort: {
      type: "object",
      description:
        "every layout: how the notes are ordered, over every match. `by` is a column of the table (" +
        TABLE_COLUMNS.join(", ") +
        "; these names are reserved), a property (`due`) or `abs(<property>)` for the magnitude of a number or money; `desc` runs it backwards. Without it, the latest updated first",
      required: ["by"],
      properties: {
        by: { type: "string", examples: ["updated", "due", "abs(amount)"] },
        desc: { type: "boolean" },
      },
    },
    groupBy: {
      description:
        "board and sections: its groups (a board's columns, the sections). `prefix`: a column per value of the tags starting with it (`status:` → todo, doing…), `columns` first and shown even when empty. `tags`: a column per tag. `checklist`: by the checklist's progress. `month` (since layouts v5): a group per month of the date `property`, newest first. Each adds a column for notes in none, which `hideNone` leaves out for `prefix`, `tags` and `month` (the notes still match the search). Without a `groupBy`, or `status:` without `columns`, the app shows todo, doing, later, done. Moving a note changes its tags, but for `month` and `checklist`, which are read from the note and not moved by hand",
      oneOf: [
        objectOf(domain.GROUP_BY_SHAPES[0], {
          by: { const: "prefix" },
          prefix: { type: "string", minLength: 1 },
          columns: { type: "array", items: { type: "string" } },
          hideNone: { type: "boolean" },
        }),
        objectOf(domain.GROUP_BY_SHAPES[1], {
          by: { const: "tags" },
          tags: { type: "array", items: { type: "string" } },
          hideNone: { type: "boolean" },
        }),
        objectOf(domain.GROUP_BY_SHAPES[2], { by: { const: "checklist" } }),
        objectOf(domain.GROUP_BY_SHAPES[3], {
          by: { const: "month" },
          property: { type: "string", minLength: 1 },
          hideNone: { type: "boolean" },
        }),
      ],
    },
    groups: {
      type: "object",
      description:
        "board and sections: each group's rules, by the group's key (a prefix's value such as `doing`, a tag, or the checklist's none/todo/doing/done). `limit`: how many it should hold; passing it is shown, never refused. `latest`: show only that many, the latest updated, with a way to the rest. Merged group by group, so `{ groups: { doing: { limit: null } } }` takes one limit away",
      additionalProperties: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1 },
          latest: { type: "integer", minimum: 1 },
        },
      },
    },
    tableColumns: {
      type: "array",
      items: { type: "string", enum: TABLE_COLUMNS },
      description:
        "table (since layouts v4): the columns shown besides the properties, the title always first; without it every column shows",
    },
    tableNarrow: {
      type: "string",
      enum: TABLE_NARROW,
      description:
        "table (since layouts v8): how it shows on a phone: as the list (`list`, the default), the table scrolling sideways (`scroll`) or each row stacked into the width (`stacked`)",
    },
    properties: {
      type: "array",
      items: { type: "string" },
      description: `every layout that shows notes (since layouts v4): the property names it shows, in order, a column each in a table and a labelled value on cards and rows. A list replaces the old one`,
    },
    highlight: {
      type: "array",
      description:
        "every layout that shows notes (since layouts v4): rules highlighting a property value, tried in order, the first met wins; notes in the view's \"done\" group (`<prefix>done` of its grouping, a `done` tag, or a finished checklist; the status board's without a grouping) are skipped. The property a rule's `when` names is shown even when `properties` doesn't list it. A list replaces the old one",
      items: objectOf(domain.HighlightRuleOption, {
        when: {
          type: "string",
          description:
            "a property comparison as search writes it: `due<today`, `due<=3d` (days from today), `amount>1000`, `due:this-week`; or a formula after `=`: `= amount_brl > alert`, which needs `on`",
        },
        on: {
          type: "string",
          minLength: 1,
          description:
            "with a formula `when`: the property or formula whose value is highlighted; a formula rule without it is skipped",
        },
        tone: { type: "string", enum: HIGHLIGHT_TONES },
        style: {
          type: "string",
          enum: HIGHLIGHT_STYLES,
          description:
            "`chip` (the default): a pill with the icon, value and label; `text`: coloured text",
        },
        icon: {
          type: "string",
          enum: HIGHLIGHT_ICONS,
          description: "drawn before the value; a date shows a calendar when this is left out",
        },
        label: {
          type: "string",
          description: "said beside the value, so the state isn't colour alone",
        },
      }),
    },
    totals: {
      type: "array",
      items: { type: "string", minLength: 1 },
      description:
        "every layout that shows notes (since layouts v5): the totals it shows, in order, each `Name = formula` as `GET /api/totals` takes them. A list replaces the old one",
    },
    formulas: {
      type: "array",
      items: { type: "string", minLength: 1 },
      description:
        "every layout that shows notes (since layouts v7): the values computed for each note, each `name = expression` as `GET /api/notes` takes them in `formula`. A list replaces the old one",
    },
    rowsBy: {
      type: "string",
      enum: ROWS_BY,
      description:
        "board: one row of its columns per Space (on a wide screen, showing every Space)",
    },
  }),
  description:
    "Each layout's options, in one object so a view keeps them while it shows another layout. Options this server doesn't know are kept as sent; known ones are checked. Changed as a JSON Merge Patch (RFC 7396), with one exception, as Kubernetes' retainKeys: a `groupBy` that names its `by` keeps only the keys it sends, so a new grouping never mixes with the old",
  additionalProperties: true,
};

const View = objectOf(domain.View, {
  id: { type: "string" },
  name: { type: "string", description: "Unique, ignoring case" },
  query: { type: "string", description: "What goes in the search box, operators included" },
  layout,
  options: viewOptions,
  created_at: { type: "string", format: "date-time" },
});

const idParam = { name: "id", in: "path", required: true, schema: { type: "string" } };
const ifMatchHeader = {
  name: "If-Match",
  in: "header",
  schema: { type: "string" },
  description: "The note's ETag (or bare updated_at) the edit is based on; `*` matches any version",
};
const linkHeader = {
  name: "X-Pad-Link",
  in: "header",
  required: true,
  schema: { type: "string" },
  description: "The link's secret: a header, since a host may log addresses",
};
const linkTokenParam = { name: "token", in: "path", required: true, schema: { type: "string" } };
const linksParam = {
  name: "links",
  in: "query",
  schema: { type: "string", enum: ["id"] },
  description:
    "`id`: the `[[Title]]` / `[[Title|text]]` links in the text sent become `[[id|Title]]` / `[[id|text]]` where a note is named, so they keep pointing at it after a rename; links naming no note, and any text sent without this, are stored as written. On `replace`, each edit's `new` text is converted as it is sent, so a later edit's `old` must quote the stored `[[id|Title]]` form",
};
const json = (schema: object) => ({ content: { "application/json": { schema } } });
const notFound = { description: "Not found", ...json({ $ref: "#/components/schemas/Error" }) };
const noteEtag = {
  ETag: {
    description:
      "The note's version (`updated_at`) and a hash of what changes without it, such as its page or `subpages`; send it back in If-Match, which compares only the version, or in If-None-Match",
    schema: { type: "string" },
  },
};
const locationHeader = (description: string) => ({
  Location: { description, schema: { type: "string", format: "uri-reference" } },
});
const noteResponse = (description: string, headers: Record<string, object> = {}) => ({
  description,
  headers: { ...noteEtag, ...headers },
  ...json({ $ref: "#/components/schemas/AnsweredNote" }),
});
// Notes and polled collections answer 304 to the ETag the client already holds.
const ifNoneMatch = {
  name: "If-None-Match",
  in: "header",
  schema: { type: "string" },
  description:
    "The ETag of the last answer: if nothing changed since, the answer is 304 with no body",
};
const ActivityAction = {
  type: "string",
  enum: ACTIVITY_ACTIONS,
  description: "What kind of write was recorded",
};

const ViewSnapshot = objectOf(domain.ViewSnapshot, {
  name: { type: "string" },
  query: { type: "string" },
  layout,
  options: viewOptions,
});

const ActivityEntry = {
  ...objectOf(domain.ActivityEntry, {
    id: { type: "integer" },
    created_at: { type: "string", format: "date-time" },
    author: { type: "string", description: `Who made the write ${WHO_SAYS}` },
    ...origin,
    action: ActivityAction,
    target: { type: "string", description: "The note's or view's id" },
    title: {
      type: ["string", "null"],
      description:
        "The note's title or the view's name now, in the trash too; null once deleted for good",
    },
    detail: {
      oneOf: [
        {
          type: "object",
          description:
            "What undoing this change needs: revision_id for a note edit or creation, previous_parent_id when a note moved pages, previous (name, query, layout, options) for a view update, or via (the id of the note whose link had brought this one's in) when a link is revoked, or renewed (true) when a link already there got a new secret. Never holds a share token.",
          properties: {
            revision_id: { type: "integer" },
            previous_parent_id: { type: ["string", "null"] },
            previous: ViewSnapshot,
            via: { type: "string" },
            renewed: { type: "boolean" },
          },
        },
        { type: "null" },
      ],
    },
    reviewed_at: {
      type: ["string", "null"],
      format: "date-time",
      description: "When the change was marked reviewed; null until then",
    },
  }),
  description:
    "One write to the scratchpad, recorded in the same transaction as the write. Edits folded into one revision are one entry.",
};

const activityIds = {
  required: true,
  ...json({
    type: "object",
    required: ["ids"],
    properties: {
      ids: {
        type: "array",
        minItems: 1,
        items: { type: "integer", minimum: 1 },
        description: "Ids of activity entries",
      },
    },
  }),
};
const activityFilters = [
  ...queryParams(WRITER_FILTERS),
  {
    name: "since",
    in: "query",
    schema: { type: "string", format: "date-time" },
    description: "Only entries at or after this ISO date-time",
  },
  {
    name: "target",
    in: "query",
    schema: { type: "string" },
    description: "Only entries for this note or view id",
  },
  {
    name: "reviewed",
    in: "query",
    schema: { type: "boolean" },
    description: "`true` for reviewed entries, `false` for unreviewed",
  },
];
const movedPage = {
  type: ["object", "null"],
  description: "null: the top",
  required: ["id", "title"],
  properties: {
    id: { type: "string" },
    title: { type: ["string", "null"], description: "null once deleted for good" },
  },
};
const activityChange = {
  type: "object",
  required: ["entry", "diff", "move", "view"],
  properties: {
    entry: { $ref: "#/components/schemas/ActivityEntry" },
    diff: {
      description: "A note's creation or edit: its revision against the one before it",
      oneOf: [{ $ref: "#/components/schemas/Diff" }, { type: "null" }],
    },
    move: {
      description: "A note moved to another page",
      oneOf: [
        {
          type: "object",
          required: ["from", "to"],
          properties: { from: movedPage, to: movedPage },
        },
        { type: "null" },
      ],
    },
    view: {
      description: "A view's settings before and after (null once it is deleted for good)",
      oneOf: [
        {
          type: "object",
          required: ["from", "to"],
          properties: { from: ViewSnapshot, to: { oneOf: [ViewSnapshot, { type: "null" }] } },
        },
        { type: "null" },
      ],
    },
  },
};
const revertConflict = {
  ...activityChange,
  required: [...activityChange.required, "reason", "message", "changed"],
  properties: {
    ...activityChange.properties,
    reason: { type: "string", enum: Object.keys(REVERT_REASONS) },
    message: { type: "string", description: "The reason, for people" },
    changed: {
      description: "With `changedSince`: whose later change was kept, and when it was made",
      oneOf: [
        {
          type: "object",
          required: ["author", "at"],
          properties: {
            author: { type: "string" },
            at: { type: "string", format: "date-time" },
          },
        },
        { type: "null" },
      ],
    },
  },
};

const ExportedActivity = {
  type: "object",
  description:
    "An activity entry as written to an archive, oldest first. The database's own id and revision id stay out: revision_index names the target note's revision by 0-based position.",
  required: ["created_at", "author", "action", "target"],
  properties: {
    created_at: { type: "string", format: "date-time" },
    author: { type: "string" },
    ...origin,
    action: ActivityAction,
    target: { type: "string" },
    detail: {
      oneOf: [
        {
          type: "object",
          properties: {
            revision_index: { type: "integer", minimum: 0 },
            previous_parent_id: { type: ["string", "null"] },
            previous: ViewSnapshot,
            via: { type: "string" },
          },
        },
        { type: "null" },
      ],
    },
    reviewed_at: { type: ["string", "null"], format: "date-time" },
  },
};

const ExportedRevision = {
  type: "object",
  description:
    "A revision as written to an archive: content as of updated_at. The list is oldest first; the database's own ids stay out.",
  required: ["title", "body", "tags", "kind", "author", "updated_at"],
  properties: {
    title: { type: "string" },
    body: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    kind: archiveKind,
    author: { type: "string" },
    ...origin,
    updated_at: { type: "string", format: "date-time" },
    added: { type: "integer", description: "Counted again from the bodies when left out" },
    removed: { type: "integer", description: "Counted again from the bodies when left out" },
  },
};

const inTrash = {
  type: "string",
  format: "date-time",
  description:
    "Only on an item in the trash, exported with deleted=true: when it was deleted. An import puts it back in the trash, its 30 days counted from then",
};

// A note as exported: the note without what is derived on each read (so never written), and its
// history.
const DERIVED = new Set(["progress", "subpages", "space_id"]);
// An archive from before they were recorded has neither.
const NOT_REQUIRED = new Set([...DERIVED, ...Object.keys(origin)]);
const exportedProperties = Object.fromEntries(
  Object.entries(Note.properties).filter(([name]) => !DERIVED.has(name)),
);
const ExportedNote = {
  type: "object",
  required: [...Object.keys(Note.properties).filter((name) => !NOT_REQUIRED.has(name)), "kind"],
  properties: {
    ...exportedProperties,
    kind: archiveKind,
    revisions: {
      type: "array",
      items: ExportedRevision,
      description: "Oldest first; left out when exported with history=false",
    },
    deleted_at: inTrash,
  },
};

const ExportArchive = {
  type: "object",
  description:
    "The portable archive: how a user moves between deployments, and their backup. Specified in docs/export-format.md. Importers read version 1 (a bare array of notes) and 2, ignore fields they don't know, and refuse a version newer than they read.",
  required: ["format", "version", "exported_at", "notes", "views", "pins"],
  properties: {
    format: { const: ARCHIVE_FORMAT },
    version: { const: ARCHIVE_VERSION },
    exported_at: { type: "string", format: "date-time" },
    source: {
      type: "object",
      description: "Where it came from, for people; never read back",
      properties: { app_version: { type: "string" } },
    },
    notes: { type: "array", items: ExportedNote },
    views: {
      type: "array",
      items: {
        allOf: [
          { $ref: "#/components/schemas/View" },
          { type: "object", properties: { deleted_at: inTrash } },
        ],
      },
    },
    pins: {
      type: "array",
      description: "In the order they were pinned",
      items: {
        type: "object",
        required: ["note_id", "pinned_at"],
        properties: {
          note_id: { type: "string" },
          pinned_at: { type: "string", format: "date-time" },
        },
      },
    },
    activity: {
      type: "array",
      description:
        "Optional in version 2 (skipped by older readers): the activity log, oldest first; present on whole exports with history and left out on filtered subsets or history=false",
      items: ExportedActivity,
    },
  },
};

const tally = (description: string) => ({
  type: "object",
  description,
  required: ["created", "skipped"],
  properties: { created: { type: "integer" }, skipped: { type: "integer" } },
});

/** What `message` says beyond the code, for a client that words it in another language. */
const SAID = {
  rule: { type: "string", enum: Object.keys(RULES), description: "The rule `message` says" },
  params: {
    type: "array",
    items: { type: "string" },
    description: "What the rule's sentence names, in order",
  },
  within: {
    type: "array",
    items: { type: "string" },
    description:
      "The total or formulas that lead to the fault, outermost first; `message` starts with them",
  },
};

const ImportResult = {
  type: "object",
  required: ["created", "skipped", "failed", "views", "pins"],
  properties: {
    created: { type: "integer", description: "Notes written" },
    skipped: {
      type: "integer",
      description: "Notes whose id exists here; left exactly as they were",
    },
    views: tally("Views; one whose name exists is skipped"),
    pins: tally("Pins, only for notes this import created; others are skipped"),
    activity: tally("Activity log entries restored from the archive; duplicates are skipped"),
    failed: {
      type: "array",
      description: "Items that could not be imported, each alone: the rest were",
      items: {
        type: "object",
        required: ["item", "message", "error", "part"],
        properties: {
          item: { type: "string", description: "e.g. `note 3` or `pin <note id>`" },
          message: { type: "string", description: "Why, in English" },
          error: { type: "string", enum: ERROR_CODES, description: "Stable code to branch on" },
          ...SAID,
          part: {
            type: "string",
            enum: IMPORT_PARTS,
            description: "What failed; `parent` is a note's place under its page",
          },
          position: {
            type: "integer",
            description: "The item's place in the file's list of that part, counted from 1",
          },
          id: { type: "string", description: "The note's id, when the item is named by it" },
        },
      },
    },
  },
};

const problemsHeader = {
  "X-Pad-Problems": {
    description:
      "What is wrong with a request answered all the same, as a JSON list of `Problem`: a parameter or a field the endpoint doesn't have, or a search with a condition or an operator that can't be read. On every endpoint under /api, and absent when nothing is",
    schema: { type: "string" },
  },
};
const polledResponses = (description: string, schema: object) => ({
  200: {
    description,
    headers: {
      ETag: {
        description:
          "Changes whenever anything is written, not only this collection; send it back in If-None-Match",
        schema: { type: "string" },
      },
      ...problemsHeader,
    },
    ...json(schema),
  },
  304: { description: "Nothing was written since the ETag in If-None-Match" },
});
const componentsSchema = {
  type: "object",
  required: ["dialect_version", "format", "rules", "components"],
  properties: {
    dialect_version: { type: "integer" },
    format: { type: "string", enum: ["toml"] },
    rules: { type: "array", items: { type: "string" } },
    components: {
      type: "array",
      items: {
        type: "object",
        required: [
          "name",
          "version",
          "versions",
          "fence",
          "format",
          "summary",
          "nestable",
          "fields",
          "examples",
        ],
        properties: {
          name: { type: "string" },
          version: { type: "integer" },
          versions: { type: "array", items: { type: "integer" } },
          fence: { type: "string" },
          format: { type: "string", enum: ["toml"] },
          summary: { type: "string" },
          nestable: { type: "boolean" },
          fields: {
            type: "array",
            items: {
              type: "object",
              required: ["name", "type", "required", "description"],
              properties: {
                name: { type: "string" },
                type: { type: "string" },
                required: { type: "boolean" },
                description: { type: "string" },
                values: { type: "array", items: { type: "string" } },
                default: { type: ["string", "number", "boolean"] },
                most: { type: "integer", description: "A greater number reads as this one" },
                keys: {
                  type: "array",
                  items: { type: "string" },
                  description: "For a table, or an array of them: the fields each entry holds",
                },
              },
            },
          },
          examples: {
            type: "array",
            items: {
              type: "object",
              required: ["title", "block"],
              properties: {
                title: { type: "string" },
                block: { type: "string" },
                sample_data: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["title", "tags"],
                    properties: {
                      title: { type: "string" },
                      tags: { type: "array", items: { type: "string" } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};
const docsLangParam = {
  name: "lang",
  in: "query",
  schema: { type: "string", enum: DOCS_LANGS, default: "en" },
};
const onboardingSchema = {
  type: "object",
  required: ["steps", "dismissed", "notes"],
  properties: {
    steps: {
      type: "array",
      description:
        "Every step, in order. One is done once the person's own writes show it, or their app reports it, and stays done",
      items: {
        type: "object",
        required: ["name", "done"],
        properties: {
          name: { type: "string", enum: ONBOARDING_STEPS },
          done: { type: "boolean" },
        },
      },
    },
    dismissed: {
      type: "boolean",
      description:
        "Closed by the person or by finishing the last step; true too for an account that never had a checklist",
    },
    notes: {
      type: "array",
      description: "The starter notes there still are, by what each is for",
      items: {
        type: "object",
        required: ["name", "id", "title"],
        properties: {
          name: { type: "string", enum: STARTER_NAMES },
          id: { type: "string" },
          title: { type: "string" },
        },
      },
    },
  },
};
const starterLangParam = {
  ...docsLangParam,
  description: "The language the starter notes are written in",
};
const docsEntryFields = {
  name: { type: "string" },
  title: { type: "string" },
  summary: { type: "string" },
  group: { type: "string", enum: DOCS_GROUPS, description: "What the page is for" },
};
const docsPageFields = {
  ...docsEntryFields,
  lang: { type: "string", enum: DOCS_LANGS },
  advanced: {
    type: ["string", "null"],
    description: "How to write it by hand: blocks, formulas and searches",
  },
  controls: { type: "boolean", description: "Whether the app has a control for it" },
  app: {
    type: "string",
    description: "How to do it with the app's controls, or a line saying there is none",
  },
};
const docsPageSchema = {
  type: "object",
  required: Object.keys(docsPageFields),
  properties: docsPageFields,
};
const error = (description: string) => ({
  description,
  ...json({ $ref: "#/components/schemas/Error" }),
});
const preconditionFailed = error(
  "The note changed since If-Match (noteChanged): fetch it, merge, retry",
);
const unsupportedMediaType = (accepted: readonly string[], patch = false) => ({
  description: `Unsupported Content-Type (unsupportedMediaType); send ${accepted.join(", ")}`,
  ...(patch && {
    headers: {
      "Accept-Patch": {
        description: "Media types accepted by PATCH on this resource (RFC 5789)",
        schema: { type: "string", example: accepted.join(", ") },
      },
    },
  }),
  ...json({ $ref: "#/components/schemas/Error" }),
});

const [tzParam] = queryParams({ tz: NOTE_FILTERS.tz });

// A view's formulas and inputs, as `GET /api/notes` and `GET /api/totals` take them.
const formulaParam = {
  name: "formula",
  in: "query",
  explode: true,
  schema: { type: "array", items: { type: "string" } },
  description:
    "A value computed for each note, `name = expression` (`days_left = days(today(), due)`); repeat it. A formula reads properties, `input`s and earlier formulas; a list answers each note with `computed: { name: <value> }` beside it, `sort=<name>` orders by one over every match, and a total can aggregate it (`sum(name)`). A formula that doesn't read or loops is a 400 invalidFormula with its `position`",
};

const inputParam = {
  name: "input",
  in: "query",
  explode: true,
  schema: { type: "array", items: { type: "string" } },
  description:
    "A value formulas and totals read by name, `name=value`; repeat it. The value is a number (`5.40`), money (`usd 10`), a date (`2026-12-31`) or text. `today()` is the day in `tz`",
};

const thisParam = {
  name: "this",
  in: "query",
  schema: { type: "string" },
  description:
    'The id of the note a formula\'s `history("this", …)` names: the one holding the block. Without it, `this` is a 400 invalidFormula',
};

/** A search of notes: an operation that takes it tells what is wrong with it. */
export const searchParam = {
  name: "q",
  in: "query",
  schema: { type: "string" },
  description:
    "Full-text search. `author:<who>`, `client:<name>`, `caller:<name>`, `model:<id>` and `#<tag>` narrow it, e.g. `#checklist #launch seo`, `author:agent` or `client:mcp`. `#status:*` is any value of a tag prefix, `#a|#b` either tag, a property's value compared (`#amount<0`, `#pages>=300`, `#due<2026-12-20`, `#amount<brl-100`: `<`, `<=`, `>`, `>=` with a date, a number or money; a number fits money in any currency, money only its own; a date may be `today`, `7d` or `-7d`) a property's magnitude (`#abs(amount)>=100`, `#abs(amount)=20`, `#abs(amount)>=brl100`: `abs()` is the one function, `=` is allowed only with it; dates and text never match) or a range of dates (`#date:this-week`, `this-month`, `last-month`, `this-year`; weeks start on Monday), `in:<page id or title>` the notes under a page at any depth (a title names the latest updated note with it; quote one with spaces), and a leading `-` excludes: `-#log`, `-author:human`, `-client:mcp` (which keeps the notes that name no client). The retired `kind:reference` still reads as `#reference`, and `kind:note` as `-#reference`",
};

// What narrows the list; the export takes the same, so "export these notes" is the current search.
const listFilters = [
  searchParam,
  ...queryParams(WRITER_FILTERS),
  {
    name: "tag",
    in: "query",
    schema: { type: "array", items: { type: "string" } },
    explode: true,
    description: "Repeat to require several tags",
  },
  ...queryParams(NOTE_FILTERS),
];

const Template = {
  ...objectOf(domain.Template, {
    id: { type: "string" },
    title: { type: "string" },
    body: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    updated_at: { type: "string", format: "date-time" },
  }),
  description: `A live note tagged \`${TEMPLATE_TAG}\`, to make new notes from (POST /api/notes with template).`,
};

const RecurringRule = {
  type: "object",
  description: `A live ${TEMPLATE_TAG} note carrying \`every:<cycle>\` and \`next:YYYY-MM-DD\` (and optionally \`until:\`, \`tz:\` and \`into:\`; the server adds \`anchor:<day>\` when a month clamps, so Jan 31 goes Feb 28 then Mar 31): when \`next\` has come, a note is made from it and \`next\` moves one cycle on.`,
  required: ["id", "title", "cycle", "next", "until", "tz", "target", "runs", "problems"],
  properties: {
    id: { type: "string", description: "the template note's id" },
    title: { type: "string" },
    cycle: {
      type: ["string", "null"],
      description:
        "daily, weekly, monthly, yearly, or <n>d, <n>w, <n>m, <n>y; null when every: can't be read or isn't there",
    },
    next: {
      type: ["string", "null"],
      format: "date",
      description: "the day the next note is made; null when next: can't be read or isn't there",
    },
    until: { oneOf: [{ type: "string", format: "date" }, { type: "null" }] },
    tz: {
      oneOf: [{ type: "string" }, { type: "null" }],
      description: "the IANA zone its days are read in; null: the server's PAD_TZ, else UTC",
    },
    runs: { type: "boolean", description: "Whether its notes are made; `problems` says why not" },
    problems: { type: "array", items: { $ref: "#/components/schemas/Problem" } },
    target: {
      oneOf: [
        {
          type: "object",
          required: ["id", "title"],
          properties: { id: { type: "string" }, title: { type: "string" } },
        },
        { type: "null" },
      ],
      description:
        "the page notes are made under (into:, else the template's parent); null at the top, or when into: names no live page, in which case nothing is made",
    },
  },
};

const Space = {
  ...objectOf(domain.Space, {
    id: { type: "string" },
    title: { type: "string" },
    description: {
      type: "string",
      description: "First non-heading preview line of the Space note",
    },
    pinned: { type: "boolean" },
    tags: { type: "array", items: { type: "string" } },
    note_count: {
      type: "integer",
      description: "Total non-deleted descendant notes at any depth under this Space",
    },
    last_activity_at: {
      type: "string",
      format: "date-time",
      description: "Latest updated_at across the Space note and its non-deleted descendants",
    },
    checklist: {
      oneOf: [
        {
          type: "object",
          required: ["done", "total"],
          properties: { done: { type: "integer" }, total: { type: "integer" } },
        },
        { type: "null" },
      ],
      description: "Present only when the Space note itself contains markdown checkboxes",
    },
  }),
  description: `A top-level area (any non-deleted note tagged \`${SPACE_TAG}\`), ordered pinned first then most recent activity across the space and its descendants.`,
};

const Share = {
  type: "object",
  required: ["note_id", "title", "token", "path", "url", "created_at", "via"],
  properties: {
    note_id: { type: "string" },
    title: { type: "string" },
    token: { type: "string", pattern: SHARE_TOKEN.source, description: "The secret in the link" },
    path: {
      type: "string",
      description:
        "The page anyone holding the link reads: `/s#<token>`, or `/s/<token>` for a link made before that form, whose secret hosts may log",
    },
    url: {
      type: "string",
      format: "uri",
      description:
        "The whole link, on the server's public origin (PAD_PUBLIC_URL, else the one the request came to)",
    },
    created_at: { type: "string", format: "date-time" },
    via: {
      type: ["string", "null"],
      description:
        "The note whose share brought this one in, since its embedded views show it: revoking that share revokes this one too. Null when shared on its own",
    },
  },
};

const SharedNote = {
  type: "object",
  description:
    "A shared note as a visitor sees it: no id, tags, author or history. Each component block of `body` (`pad-view`, `pad-stat`, `pad-total`, `pad-progress`, `pad-chart`, `pad-history`, `pad-row`, `pad-form`) is replaced by a ```` ```pad-shared ```` fence naming what the server resolved for it by `ref` (`view 0`, `stat 1`, `total 2`, `progress 3`, `history 4`, `chart 5`, `row 6 7`, or `hidden`), so no search, formula or tag name of the owner's is sent. Embedded views carry their layout and options and list only the notes they show that are shared too, each with only the tags that view displays (its grouping, properties, sort and highlight rules) and never an id or author; `stats`, `totals` and `progress` hold shared-only figures; `histories` answer only for a note that is shared itself, with no author; `charts` follow the rules of `totals` and `histories`; `links` only the `[[targets]]` that name a shared note: a visitor can't tell a note that isn't shared from one that doesn't exist",
  required: ["title", "body", "updated_at", "embeds", "stats", "links"],
  properties: {
    title: { type: "string" },
    body: { type: "string", description: DIALECT },
    updated_at: { type: "string", format: "date-time" },
    embeds: {
      type: "array",
      items: {
        type: "object",
        required: ["ref", "layout", "options", "notes"],
        properties: {
          ref: { type: "integer", description: "The placeholder in `body` this answers" },
          layout: {
            type: ["string", "null"],
            description:
              "The block's layout, else its saved view's; null when neither chose one. A layout a client doesn't know shows as the list",
          },
          options: {
            ...viewOptions,
            description:
              "The layout options the view shows with, the block's over its saved view's and only those the layouts declare; the formulas of its totals are left out",
          },
          notes: {
            type: "array",
            items: {
              type: "object",
              required: ["path", "title", "body", "tags", "progress", "updated_at"],
              properties: {
                path: { type: "string", description: "The note's own shared page" },
                title: { type: "string" },
                body: { type: "string", description: DIALECT },
                tags: Note.properties.tags,
                progress: Note.properties.progress,
                updated_at: { type: "string", format: "date-time" },
              },
            },
          },
        },
      },
    },
    stats: {
      type: "array",
      description:
        "Counts for `pad-stat` components (including those nested in `pad-row`), counting shared notes only",
      items: {
        type: "object",
        required: ["ref", "label", "count"],
        properties: {
          ref: { type: "integer", description: "The placeholder in `body` this answers" },
          label: { type: "string" },
          count: { type: "integer" },
        },
      },
    },
    totals: {
      type: "array",
      description: "The `pad-total` cards, over shared notes only",
      items: {
        type: "object",
        required: ["ref", "label", "answer"],
        properties: {
          ref: { type: "integer", description: "The placeholder in `body` this answers" },
          label: { type: ["string", "null"] },
          answer: { description: "The totals answer (as `GET /api/totals`), or null" },
        },
      },
    },
    progress: {
      type: "array",
      description:
        "The `pad-progress` goals, over shared notes only: the answer holds the current value, the target and their percentage, in that order",
      items: {
        type: "object",
        required: ["ref", "label", "answer"],
        properties: {
          ref: { type: "integer", description: "The placeholder in `body` this answers" },
          label: { type: "string" },
          unit: { type: "string", description: "What the figures count, when the block says" },
          answer: { description: "The totals answer (as `GET /api/totals`), or null" },
        },
      },
    },
    charts: {
      type: "array",
      description:
        "The `pad-chart` components: a total's groups over shared notes (`answer`), or a shared note's dated values (`rows`, newest first, no author or revision)",
      items: {
        type: "object",
        required: ["ref", "kind", "label"],
        properties: {
          ref: { type: "integer" },
          kind: { type: "string", enum: [...CHART_KINDS] },
          label: { type: ["string", "null"] },
          answer: {
            type: ["object", "null"],
            description: "As `GET /api/totals` answers, its overall figures left empty",
          },
          rows: {
            type: ["array", "null"],
            items: {
              type: "object",
              required: ["value", "date"],
              properties: { value: { type: ["string", "null"] }, date: { type: "string" } },
            },
          },
        },
      },
    },
    histories: {
      type: "array",
      description:
        "The `pad-history` tables, each only of a note that is shared itself, with no author or revision",
      items: {
        type: "object",
        required: ["ref", "label", "rows"],
        properties: {
          ref: { type: "integer", description: "The placeholder in `body` this answers" },
          label: {
            type: ["string", "null"],
            description: "The block's, else the property's name, capitalized",
          },
          rows: {
            type: ["array", "null"],
            description: "Null when the note isn't shared or isn't there",
            items: {
              type: "object",
              required: ["value", "delta", "date"],
              properties: {
                value: { type: ["string", "null"] },
                delta: {
                  type: ["string", "null"],
                  description: "Null too when the row it counts from isn't sent",
                },
                date: { type: "string", format: "date" },
              },
            },
          },
        },
      },
    },
    links: {
      type: "array",
      items: {
        type: "object",
        required: ["target", "path"],
        properties: {
          target: {
            type: "string",
            description: "As written between `[[` and `]]` (or `|`), trimmed",
          },
          path: { type: "string", description: "The linked note's own page" },
        },
      },
    },
  },
};

const shareCandidates = {
  type: "array",
  items: {
    type: "object",
    required: ["id", "title", "shared"],
    properties: {
      id: { type: "string" },
      title: { type: "string" },
      shared: { type: "boolean" },
    },
  },
};

const shareResult = (description: string, headers?: Record<string, object>) => ({
  description,
  ...(headers && { headers }),
  ...json({
    type: "object",
    required: ["share", "embedded", "linked"],
    properties: {
      share: { $ref: "#/components/schemas/Share" },
      embedded: {
        type: "array",
        description: "With `embeds`: the share of each note its embedded views show",
        items: { $ref: "#/components/schemas/Share" },
      },
      linked: {
        type: "array",
        description: "With `links`: the share of each note it links to",
        items: { $ref: "#/components/schemas/Share" },
      },
    },
  }),
});

const viewPatchSchema = {
  type: "object",
  properties: {
    name: { type: "string" },
    query: { type: "string" },
    layout,
    options: {
      ...viewOptions,
      description:
        'A JSON Merge Patch (RFC 7396) on the view\'s options: keys merge, null removes one. Send only what changed, so options another client set survive. The one exception (retainKeys): a `groupBy` that names its `by` replaces the view\'s whole, keeping only the keys sent; one without `by` (`{"groupBy":{"hideNone":true}}`) merges, over the default grouping (status) when the view had none',
    },
  },
};

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "Scratchpad API",
    version: VERSION,
    description:
      "API-first scratchpad shared by humans and AI agents. With the server's own token, send `X-Pad-Author: <name>` to attribute writes, and optionally `X-Pad-Client` and `X-Pad-Caller` to say where they come from; a signed-in browser or app writes as who it signed in as, whatever it sends.",
  },
  servers: [{ url: "/" }],
  components: {
    securitySchemes: {
      bearer: {
        type: "http",
        scheme: "bearer",
        description:
          "A personal access token (`padpat_…`) or OAuth access token (`padat_…`). Each operation's `x-pad-scope` is the `<resource>:<action>:<modifier>` scope it needs; a credential without it gets 403 forbidden naming the scope, and a missing or wrong one 401 unauthorized. Scopes match exactly: `:all` does not grant `:self`.",
      },
      session: {
        type: "apiKey",
        in: "cookie",
        name: "pad_session",
        description:
          "A signed-in browser's cookie (POST /api/session). It holds the user's role scopes, writes as `human`, and requires a same-origin write check (`Sec-Fetch-Site: same-origin` or `none`, else exact `Origin` match; 403 forbidden).",
      },
    },
    schemas: {
      Problem,
      Note,
      NoteInput,
      NewNote,
      Revision,
      FullRevision,
      ActivityEntry,
      Diff,
      ResolvedLink,
      View,
      Space,
      Template,
      AnsweredNote,
      AnsweredView,
      RecurringRule,
      ExportArchive,
      ImportResult,
      Share,
      SharedNote,
      PropertyChange: {
        type: "object",
        required: ["revision", "value", "delta", "date", "author"],
        properties: {
          revision: { type: "integer", description: "The revision that made the change" },
          value: { type: ["string", "null"], description: "Null when the property was cleared" },
          delta: {
            type: ["string", "null"],
            description:
              "The change from the value before (`200`, `brl-50.00`), for numbers and money of one currency",
          },
          date: { type: "string", format: "date" },
          author: { type: "string" },
        },
      },
      Totals: {
        type: "object",
        required: ["totals", "groups"],
        properties: {
          by: {
            type: "string",
            enum: ["prefix", "month"],
            description: "How the groups were made; absent when none were asked for",
          },
          totals: { type: "array", items: { $ref: "#/components/schemas/NamedTotal" } },
          groups: {
            type: "array",
            items: {
              type: "object",
              required: ["key", "totals"],
              properties: {
                key: {
                  type: ["string", "null"],
                  description: "The group's value; null for notes in none",
                },
                totals: { type: "array", items: { $ref: "#/components/schemas/NamedTotal" } },
              },
            },
          },
        },
      },
      NamedTotal: {
        type: "object",
        required: ["name", "value"],
        properties: {
          name: { type: "string" },
          value: {
            type: "object",
            required: ["type"],
            description:
              "`number`, `money` (`amounts`: one { currency, amount } per currency, `amount` an exact decimal text), `date`, `text`, or `none` (nothing to show)",
            properties: {
              type: { type: "string", enum: ["number", "money", "date", "text", "none"] },
              number: { type: "number" },
              date: { type: "string" },
              text: { type: "string" },
              amounts: {
                type: "array",
                items: {
                  type: "object",
                  required: ["currency", "amount"],
                  properties: { currency: { type: "string" }, amount: { type: "string" } },
                },
              },
            },
          },
        },
      },
      Error: {
        type: "object",
        required: ["error", "message"],
        properties: {
          position: {
            type: "integer",
            description:
              "invalidFormula: the character of `formula` the fault is at, counted from 0",
          },
          formula: {
            type: "string",
            description: "invalidFormula: the line of formulas with the fault, as it was sent",
          },
          error: { type: "string", enum: ERROR_CODES, description: "Stable code to branch on" },
          message: { type: "string", description: "English explanation for people and agents" },
          problems: {
            type: "array",
            items: { $ref: "#/components/schemas/Problem" },
            description:
              "Every field or parameter that can't be read, when that is what is wrong; `message` is the first one's",
          },
          ...SAID,
        },
      },
    },
  },
  security: [{ bearer: [] }, { session: [] }, {}],
  paths: {
    "/api/auth/status": {
      get: {
        operationId: "authStatus",
        summary: "Whether first-run owner setup is still required",
        security: [{}],
        responses: {
          200: {
            description: "Setup status",
            ...json({
              type: "object",
              required: ["needs_setup"],
              properties: { needs_setup: { type: "boolean" } },
            }),
          },
        },
      },
    },
    "/api/auth/setup": {
      post: {
        operationId: "setupOwner",
        summary: "Claim the initial owner account once with the setup token and credentials",
        security: [{}],
        parameters: [starterLangParam],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["setup_token", "username", "password"],
            properties: {
              setup_token: { type: "string" },
              username: { type: "string" },
              password: { type: "string" },
              name: { type: "string" },
            },
          }),
        },
        responses: {
          201: {
            description: "Owner configured and signed in",
            headers: {
              Location: { description: "The current session", schema: { type: "string" } },
            },
          },
          400: error("Invalid setup payload (invalidBody, invalidJson)"),
          401: error("Invalid setup token (unauthorized)"),
          403: error("Sent by another site's page (forbidden)"),
          409: error("Setup already completed or username taken (setupClosed, usernameTaken)"),
          429: error("Too many setup attempts (tooManyRequests)"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/session": {
      get: {
        operationId: "getSession",
        summary: "The signed-in user and when the session expires",
        responses: {
          200: {
            description: "The session and signed-in user",
            ...json({
              type: "object",
              required: ["expires_at", "user"],
              properties: {
                expires_at: { type: "string", format: "date-time" },
                user: { type: "object" },
              },
            }),
          },
          401: error(
            "The cookie's session has ended or there is none, or the bearer token is wrong (unauthorized)",
          ),
          404: error("The request carries no session, as with a bearer token (sessionNotFound)"),
        },
      },
      post: {
        operationId: "signIn",
        summary:
          "Sign a browser in with username and password for a session cookie that ends after 30 days without use",
        security: [{}],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["username", "password"],
            properties: {
              username: { type: "string" },
              password: { type: "string" },
            },
          }),
        },
        responses: {
          204: {
            description:
              "Signed in: Set-Cookie pad_session (HttpOnly, SameSite=Strict, Secure except over http on loopback), and beside it pad_signed_in, readable by the page: another for each sign-in, then the account's id, and proof of nothing",
          },
          400: error(
            "username or password is missing, or the body is over 16 KiB (invalidBody, invalidJson)",
          ),
          401: error("Wrong username or password (unauthorized)"),
          403: error("Sent by another site's page (forbidden)"),
          429: error("Too many sign-in attempts (tooManyRequests)"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
      delete: {
        operationId: "signOut",
        summary: "Sign out: ends the cookie's session and clears pad_session and pad_signed_in",
        security: [{ session: [] }, {}],
        responses: {
          204: { description: "Signed out (or already was)" },
          403: error("Sent by another site's page (forbidden)"),
        },
      },
    },
    "/api/account": {
      delete: {
        operationId: "deleteAccount",
        summary:
          "Leave the instance (removes the signed-in user's account), confirmed by their password",
        parameters: [
          {
            name: "purge",
            in: "query",
            schema: { type: "boolean", default: false },
            description:
              "When true, deletes all database rows immediately instead of waiting 30 days",
          },
        ],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["current_password"],
            properties: { current_password: { type: "string" } },
          }),
        },
        responses: {
          204: {
            description:
              "Account removed; sessions, OAuth grants, shares revoked and backups queued for deletion",
          },
          400: error(
            "The password is missing, or the body is over 16 KiB (invalidBody, invalidJson)",
          ),
          401: error("Not signed in (unauthorized)"),
          403: error(
            "The current password is wrong (`rule`: wrongPassword), the credential lacks sessions:manage:self, or another site's page sent it (forbidden)",
          ),
          409: error("Cannot remove the last active admin (lastAdmin)"),
          415: unsupportedMediaType(["application/json"]),
          429: error("Too many attempts (tooManyRequests)"),
        },
      },
    },
    "/api/account/password": {
      put: {
        operationId: "changePassword",
        summary:
          "Change your own password: signs out your other browsers; connected apps and access tokens keep working",
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["current_password", "new_password"],
            properties: {
              current_password: { type: "string" },
              new_password: { type: "string", minLength: PASSWORD_MIN, maxLength: PASSWORD_MAX },
            },
          }),
        },
        responses: {
          204: { description: "Changed" },
          400: error(
            "A field is missing, the new password's length isn't accepted, or the body is over 16 KiB (invalidBody, invalidJson)",
          ),
          401: error("Not signed in (unauthorized)"),
          403: error(
            "The current password is wrong (`rule`: wrongPassword), the credential lacks sessions:manage:self, or another site's page sent it (forbidden)",
          ),
          415: unsupportedMediaType(["application/json"]),
          429: error("Too many attempts (tooManyRequests)"),
        },
      },
    },
    "/api/users": {
      get: {
        operationId: "listUsers",
        summary: "List users and their assigned roles",
        responses: {
          200: {
            description: "Users (never includes password hashes)",
            ...json({ type: "array", items: { type: "object" } }),
          },
        },
      },
    },
    "/api/users/{id}": {
      delete: {
        operationId: "removeUser",
        summary: "Remove a lower-ranked user",
        parameters: [
          idParam,
          {
            name: "purge",
            in: "query",
            schema: { type: "boolean", default: false },
            description:
              "When true, deletes all database rows immediately instead of waiting 30 days",
          },
        ],
        responses: {
          204: {
            description:
              "User removed; sessions, OAuth grants, shares revoked and backups queued for deletion",
          },
          401: error("Not signed in (unauthorized)"),
          403: error(
            "Credential lacks users:remove:all or target role is equal/higher (forbidden)",
          ),
          404: error("User not found (userNotFound)"),
          409: error("Cannot remove the last active admin (lastAdmin)"),
        },
      },
    },
    "/api/roles": {
      get: {
        operationId: "listRoles",
        summary: "List roles with their rank positions and scopes",
        responses: {
          200: {
            description: "Roles ordered by highest position first",
            ...json({ type: "array", items: { type: "object" } }),
          },
        },
      },
    },
    "/api/invites": {
      get: {
        operationId: "listInvites",
        summary: "List invite links without their secret tokens",
        responses: {
          200: {
            description: "Invites, newest first",
            ...json({ type: "array", items: { type: "object" } }),
          },
        },
      },
      post: {
        operationId: "createInvite",
        summary: "Create a single-use expiring invite link for a strictly lower-ranked role",
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["role_id"],
            properties: { role_id: { type: "string" } },
          }),
        },
        responses: {
          201: {
            description: "Created invite with its secret token and URL, returned once",
            headers: {
              Location: { description: "The created invite", schema: { type: "string" } },
            },
          },
          400: error("Unknown or missing role_id (invalidBody)"),
          403: error("Role is equal to or above the caller's rank (forbidden)"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/invites/{id}": {
      parameters: [idParam],
      delete: {
        operationId: "revokeInvite",
        summary: "Revoke an unused invite link for a strictly lower-ranked role",
        responses: {
          204: { description: "Invite revoked" },
          403: error("Role is equal to or above the caller's rank (forbidden)"),
          404: error("No unused invite has this id (inviteNotFound)"),
        },
      },
    },
    "/api/invites/preview": {
      get: {
        operationId: "previewInvite",
        summary: "Preview an invite's role, expiry, and status without revealing secrets",
        security: [{}],
        parameters: [linkHeader],
        responses: {
          200: { description: "Invite preview", ...json({ type: "object" }) },
          404: error("Invite token not found or revoked (inviteNotFound)"),
        },
      },
    },
    "/api/invites/accept": {
      post: {
        operationId: "acceptInvite",
        summary: "Accept a single-use invite, create the user, and sign in",
        security: [{}],
        parameters: [linkHeader, starterLangParam],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["username", "password"],
            properties: {
              username: { type: "string" },
              password: { type: "string" },
              name: { type: "string" },
            },
          }),
        },
        responses: {
          201: {
            description: "Account created and signed in",
            headers: {
              Location: { description: "The current session", schema: { type: "string" } },
            },
          },
          400: error("Invalid credentials (invalidBody, invalidJson)"),
          403: error("Sent by another site's page (forbidden)"),
          404: error("Invite token not found or revoked (inviteNotFound)"),
          409: error("Username already taken (usernameTaken)"),
          410: error("Invite expired or already used (inviteExpired)"),
          429: error("Too many accept attempts (tooManyRequests)"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/invites/preview/{token}": {
      get: {
        operationId: "previewInviteByAddress",
        deprecated: true,
        summary: "Preview an invite's role, expiry, and status without revealing secrets",
        description:
          "As `GET /api/invites/preview`, which takes the secret in a header: here it is in the address, which a host may log",
        security: [{}],
        parameters: [linkTokenParam],
        responses: {
          200: { description: "Invite preview", ...json({ type: "object" }) },
          404: error("Invite token not found or revoked (inviteNotFound)"),
        },
      },
    },
    "/api/invites/{token}/accept": {
      post: {
        operationId: "acceptInviteByAddress",
        deprecated: true,
        summary: "Accept a single-use invite, create the user, and sign in",
        description:
          "As `POST /api/invites/accept`, which takes the secret in a header: here it is in the address, which a host may log",
        security: [{}],
        parameters: [linkTokenParam, starterLangParam],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["username", "password"],
            properties: {
              username: { type: "string" },
              password: { type: "string" },
              name: { type: "string" },
            },
          }),
        },
        responses: {
          201: {
            description: "Account created and signed in",
            headers: {
              Location: { description: "The current session", schema: { type: "string" } },
            },
          },
          400: error("Invalid credentials (invalidBody, invalidJson)"),
          403: error("Sent by another site's page (forbidden)"),
          404: error("Invite token not found or revoked (inviteNotFound)"),
          409: error("Username already taken (usernameTaken)"),
          410: error("Invite expired or already used (inviteExpired)"),
          429: error("Too many accept attempts (tooManyRequests)"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/sessions": {
      get: {
        operationId: "listSessions",
        summary: "The signed-in browsers, the last used first",
        responses: {
          200: {
            description: "Live sessions",
            ...json({
              type: "array",
              items: {
                type: "object",
                required: [
                  "id",
                  "user_agent",
                  "created_at",
                  "last_used_at",
                  "expires_at",
                  "current",
                ],
                properties: {
                  id: { type: "string" },
                  user_agent: { type: "string" },
                  created_at: { type: "string", format: "date-time" },
                  last_used_at: { type: "string", format: "date-time" },
                  expires_at: { type: "string", format: "date-time" },
                  current: { type: "boolean", description: "The one this request came with" },
                },
              },
            }),
          },
        },
      },
    },
    "/api/sessions/{id}": {
      parameters: [idParam],
      delete: {
        operationId: "revokeSession",
        summary: "Sign a browser out",
        responses: {
          204: { description: "Signed out" },
          404: error("No live session has this id (sessionNotFound)"),
        },
      },
    },
    "/api/oauth/authorization": {
      get: {
        operationId: "getAuthorization",
        summary: "What an app's sign-in request asks, checked: the consent screen's content",
        description:
          "Needs the person's session (`oauth:approve:self`, which no app holds). Takes the authorization request's query (`client_id`, `redirect_uri`, `response_type=code`, `code_challenge`, `code_challenge_method=S256`, `scope`, `state`). A program on the person's own machine (a loopback redirect) may also say what it would be recorded as: `pad_author`, `pad_caller` and `pad_clients` (`mcp pad`). A request that can't be trusted is a 400 told on the screen, never redirected to the app.",
        responses: {
          200: {
            description: "Who asks and what",
            ...json({
              type: "object",
              required: [
                "client_name",
                "redirect_uri",
                "scopes",
                "as_human",
                "author",
                "caller",
                "allowed_clients",
              ],
              properties: {
                client_name: { type: "string" },
                redirect_uri: { type: "string" },
                scopes: { type: "array", items: { type: "string" } },
                as_human: {
                  type: "boolean",
                  description: "Whether it asks to write as the person",
                },
                ...attribution,
                author: {
                  type: "string",
                  description:
                    "The name its writes carry unless it writes as the person, to show and let them change",
                },
              },
            }),
          },
          400: error("The request isn't valid (invalidAuthorization)"),
        },
      },
      post: {
        operationId: "answerAuthorization",
        summary: "Allow or deny an app: the address to send the browser to",
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: [
              "client_id",
              "code_challenge",
              "code_challenge_method",
              "response_type",
              "decision",
            ],
            properties: {
              decision: { type: "string", enum: ["allow", "deny"] },
              as: {
                type: "string",
                enum: ["human", "app"],
                description: "`human`: the app's writes carry the person's name",
              },
              author: {
                type: "string",
                description:
                  "With `as: app`, the name its writes carry (normalized; `human` is the person). Left out, the one suggested",
              },
              client_id: { type: "string" },
              redirect_uri: { type: "string" },
              response_type: { type: "string", enum: ["code"] },
              code_challenge: { type: "string" },
              code_challenge_method: { type: "string", enum: ["S256"] },
              scope: { type: "string" },
              state: { type: "string" },
            },
          }),
        },
        responses: {
          200: {
            description:
              "Where to send the browser: the app's redirect with `code` (or `error`), `state` and `iss`",
            ...json({
              type: "object",
              required: ["redirect_to"],
              properties: { redirect_to: { type: "string" } },
            }),
          },
          400: error("The request isn't valid (invalidAuthorization)"),
          403: error("Sent by another site's page, or by an app (forbidden)"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/oauth/grant": {
      get: {
        operationId: "getGrant",
        summary: "The app a bearer access token belongs to, for servers that pass it on",
        security: [{}],
        description:
          "Answers for an OAuth access token only: a personal access token, a session and a refresh token get 401.",
        responses: {
          200: {
            description: "A live access token",
            ...json({
              type: "object",
              required: ["id", "name", "scopes", "as_human", "author", "caller", "allowed_clients"],
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                scopes: { type: "array", items: { type: "string" } },
                as_human: { type: "boolean" },
                ...attribution,
              },
            }),
          },
          401: error("Not a live access token (unauthorized)"),
        },
      },
    },
    "/api/tokens": {
      get: {
        operationId: "listTokens",
        summary: "List your personal access tokens",
        responses: {
          200: {
            description: "Tokens belonging to the signed-in user (never includes the secret)",
            ...json({ type: "array", items: { type: "object" } }),
          },
          401: error("Not signed in (unauthorized)"),
          403: error("Credential lacks tokens:manage:self (forbidden)"),
        },
      },
      post: {
        operationId: "createToken",
        summary: "Create a personal access token (secret returned once)",
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["name", "scopes"],
            properties: {
              name: { type: "string" },
              scopes: { type: "array", items: { type: "string" } },
              author: { type: "string", enum: ["human", "token"], default: "token" },
              client: { type: "string", nullable: true },
              caller: { type: "string", nullable: true },
              expires_in: { type: "string", enum: ["1h", "1d", "30d", "never"], default: "30d" },
            },
          }),
        },
        responses: {
          201: {
            description: "Created token with its secret shown once",
            headers: {
              Location: { description: "Path of the created token", schema: { type: "string" } },
            },
            ...json({ type: "object" }),
          },
          400: error("Invalid body or unknown scope (invalidBody)"),
          401: error("Not signed in (unauthorized)"),
          403: error("Requested scope or expiry exceeds caller's credential or role (forbidden)"),
          415: error("Unsupported Content-Type (unsupportedMediaType)"),
        },
      },
    },
    "/api/tokens/{id}": {
      delete: {
        operationId: "revokeToken",
        summary: "Revoke a personal access token",
        parameters: [idParam],
        responses: {
          204: { description: "Token revoked" },
          401: error("Not signed in (unauthorized)"),
          403: error("Credential lacks tokens:manage:self (forbidden)"),
          404: error("Token not found (tokenNotFound)"),
        },
      },
    },
    "/api/oauth/grants": {
      get: {
        operationId: "listGrants",
        summary: "The connected apps, the last used first",
        responses: {
          200: {
            description: "Apps signed in with OAuth",
            ...json({
              type: "array",
              items: {
                type: "object",
                required: [
                  "id",
                  "name",
                  "scopes",
                  "as_human",
                  "author",
                  "caller",
                  "allowed_clients",
                  "created_at",
                  "last_used_at",
                ],
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                  scopes: { type: "array", items: { type: "string" } },
                  as_human: { type: "boolean" },
                  ...attribution,
                  created_at: { type: "string", format: "date-time" },
                  last_used_at: { type: "string", format: "date-time" },
                },
              },
            }),
          },
        },
      },
    },
    "/api/oauth/grants/{id}": {
      parameters: [idParam],
      delete: {
        operationId: "revokeGrant",
        summary: "Disconnect an app: its access and refresh tokens stop working at once",
        responses: {
          204: { description: "Disconnected" },
          404: error("No connected app has this id (grantNotFound)"),
        },
      },
    },
    "/api/oauth/redirects": {
      get: {
        operationId: "listOAuthRedirects",
        summary: "The redirect URIs allowed by the server and trusted by this account",
        responses: {
          200: {
            description: "Server-wide (`env`) and account-specific (`user`) redirect URIs",
            ...json({
              type: "object",
              required: ["env", "user"],
              properties: {
                env: { type: "array", items: { type: "string" } },
                user: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["id", "redirect_uri", "created_at"],
                    properties: {
                      id: { type: "string" },
                      redirect_uri: { type: "string" },
                      created_at: { type: "string", format: "date-time" },
                    },
                  },
                },
              },
            }),
          },
        },
      },
      post: {
        operationId: "addOAuthRedirect",
        summary: "Trust an exact non-loopback OAuth redirect URI for this account",
        requestBody: json({
          type: "object",
          required: ["redirect_uri"],
          properties: {
            redirect_uri: { type: "string", maxLength: 2048 },
          },
        }),
        responses: {
          201: {
            description: "Added",
            headers: {
              Location: {
                description: "Path of the created redirect entry",
                schema: { type: "string" },
              },
            },
            ...json({
              type: "object",
              required: ["id", "redirect_uri", "created_at"],
              properties: {
                id: { type: "string" },
                redirect_uri: { type: "string" },
                created_at: { type: "string", format: "date-time" },
              },
            }),
          },
          200: {
            description: "Already trusted by this account",
            ...json({
              type: "object",
              required: ["id", "redirect_uri", "created_at"],
              properties: {
                id: { type: "string" },
                redirect_uri: { type: "string" },
                created_at: { type: "string", format: "date-time" },
              },
            }),
          },
          400: error("Invalid redirect URI (invalidBody)"),
          415: error("Unsupported Content-Type (unsupportedMediaType)"),
        },
      },
    },
    "/api/oauth/redirects/{id}": {
      parameters: [idParam],
      delete: {
        operationId: "removeOAuthRedirect",
        summary: "Remove a trusted OAuth redirect URI from this account",
        responses: {
          204: { description: "Removed" },
          404: error("No trusted redirect URI has this id (redirectNotFound)"),
        },
      },
    },
    "/oauth/register": {
      post: {
        operationId: "registerClient",
        summary: "RFC 7591 dynamic client registration",
        security: [{}],
        description:
          "Open to anyone for apps with valid absolute redirect URIs (no fragments, non-loopback `http:`, or browser-only schemes). Consent and token exchange still require loopback, `PAD_OAUTH_REDIRECTS`, or a redirect URI trusted by the approving account. Errors are OAuth's (`{ error, error_description }`).",
        responses: {
          201: {
            description:
              "Registered: `client_id`, and `client_secret` unless `token_endpoint_auth_method` is `none`",
          },
        },
      },
    },
    "/oauth/token": {
      post: {
        operationId: "oauthToken",
        summary: "Trade a code or a refresh token for access and refresh tokens",
        security: [{}],
        description:
          "Form-encoded: `grant_type=authorization_code` (`code`, `redirect_uri`, `code_verifier`) or `refresh_token`. A refresh token used twice ends the grant. Errors are OAuth's.",
        responses: {
          200: {
            description:
              "`access_token` (an hour), `refresh_token`, `token_type`, `expires_in`, `scope`",
          },
        },
      },
    },
    "/oauth/revoke": {
      post: {
        operationId: "oauthRevoke",
        summary: "RFC 7009: end the grant a token belongs to",
        security: [{}],
        responses: { 200: { description: "Revoked, or the token was unknown" } },
      },
    },
    "/.well-known/oauth-authorization-server": {
      get: {
        operationId: "oauthMetadata",
        summary: "RFC 8414 authorization server metadata",
        security: [{}],
        responses: { 200: { description: "The endpoints, PKCE `S256` only" } },
      },
    },
    "/api/notes": {
      get: {
        operationId: "listNotes",
        summary: "List or full-text search notes (most recently updated first)",
        parameters: [
          ...listFilters,
          {
            name: "sort",
            in: "query",
            schema: { type: "string" },
            description:
              "Order by a column of the table (`title`, `tags`, `author`, `progress`, `updated`, which are reserved names) or by a property (the tags `<property>:<value>`), `-<name>` for descending. A property sorts dates, then numbers, then money by currency code, then text; a note with several values sorts by the earliest, and notes without the property come last. `abs(<property>)` or `-abs(<property>)` orders by magnitude, sign aside, keeping money grouped by currency; a date or text value counts as none. Without it, the latest updated first, which also breaks ties",
          },
          { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 500 } },
          { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
          formulaParam,
          inputParam,
          thisParam,
          ifNoneMatch,
        ],
        responses: polledResponses("Notes", {
          type: "array",
          items: { $ref: "#/components/schemas/Note" },
        }),
      },
      post: {
        operationId: "createNote",
        summary: "Create a note. Also accepts text/plain (the body becomes the note body).",
        parameters: [linksParam],
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/NewNote" } },
            "text/plain": { schema: { type: "string" } },
          },
        },
        responses: {
          201: noteResponse(
            "Created",
            locationHeader("Path of the created note (`/api/notes/{id}`)"),
          ),
          404: error("templateNotFound: no live template has the id or title in template"),
          409: error(
            "A note with the given id exists (noteExists), or several templates have the title in template (ambiguousTemplate): send the id",
          ),
          415: unsupportedMediaType(["application/json", "text/plain"]),
        },
      },
    },
    "/api/notes/named": {
      get: {
        operationId: "findNotesNamed",
        summary:
          "The live note a name is the id of, and the live notes titled it: how a pad-form's into, and a pad-history's and pad-chart's from, name a note",
        parameters: [
          {
            name: "name",
            in: "query",
            required: true,
            description: "An id, or a title compared exactly but for case and outer spaces",
            schema: { type: "string" },
          },
          ifNoneMatch,
        ],
        responses: polledResponses("The notes the name could mean", {
          type: "object",
          required: ["byId", "byTitle"],
          properties: {
            byId: {
              type: ["object", "null"],
              required: ["id", "title"],
              properties: { id: { type: "string" }, title: { type: "string" } },
            },
            byTitle: {
              type: "array",
              items: {
                type: "object",
                required: ["id", "title"],
                properties: { id: { type: "string" }, title: { type: "string" } },
              },
            },
          },
        }),
      },
    },
    "/api/notes/count": {
      get: {
        operationId: "countNotes",
        summary:
          "Count the notes a search finds, every page of them: the same search as listing notes",
        parameters: [...listFilters, ifNoneMatch],
        responses: polledResponses("How many notes the search finds", {
          type: "object",
          required: ["count"],
          properties: { count: { type: "integer", minimum: 0 } },
        }),
      },
    },
    "/api/totals": {
      get: {
        operationId: "getTotals",
        summary:
          "Formulas over every note a search finds (not one page), overall and for each group",
        description:
          "Each `total` is `Name = formula` (the `formulas` page): `Spent = abs(sum(amount))`, `Bills = count()`. Money keeps its currency: a sum over several answers one figure for each, and adding two currencies is a 400 invalidFormula, whose `position` is the character of the formula the fault is at. `group` is a prefix ending in `:` (`category:`), or `month:<date property>` for one group per month, newest first, the notes with none last (`key: null`).",
        parameters: [
          listFilters[0]!,
          tzParam,
          {
            name: "total",
            in: "query",
            required: true,
            explode: true,
            schema: { type: "array", items: { type: "string" } },
            description: "A total as `Name = formula`; repeat it for each",
          },
          {
            name: "group",
            in: "query",
            schema: { type: "string" },
            description: "`category:` (a prefix's values) or `month:<date property>`",
          },
          formulaParam,
          inputParam,
          thisParam,
          {
            name: "sort",
            in: "query",
            schema: { type: "string" },
            description:
              "The order a total over a `running_sum` formula adds up in, as on `GET /api/notes` (`date`, `-date`)",
          },
          ifNoneMatch,
        ],
        responses: {
          ...polledResponses("The totals", { $ref: "#/components/schemas/Totals" }),
          400: error("invalidFormula (with `position`), or invalidParam for a bad `group`"),
        },
      },
    },
    "/api/notes/{id}": {
      parameters: [idParam],
      get: {
        operationId: "getNote",
        summary: "Get one note",
        parameters: [ifNoneMatch],
        responses: {
          200: noteResponse("Note"),
          304: {
            description: "Nothing in the answer has changed since the ETag in If-None-Match",
            headers: noteEtag,
          },
          404: notFound,
        },
      },
      patch: {
        operationId: "updateNote",
        summary:
          "Update fields of a note (omitted fields are unchanged). A no-op keeps updated_at and ETag and records no revision. Send If-Match with the updated_at you edited to refuse overwriting someone else's change.",
        parameters: [ifMatchHeader, linksParam],
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/NoteInput" } },
            "text/plain": { schema: { type: "string" } },
          },
        },
        responses: {
          200: noteResponse("Note"),
          404: notFound,
          412: preconditionFailed,
          415: unsupportedMediaType(["application/json", "text/plain"], true),
        },
      },
      delete: {
        operationId: "deleteNote",
        summary: `Move a note to the trash for ${TRASH_DAYS} days`,
        description:
          "Its history, pin and place are kept for a restore; its share link is revoked. Then it is gone from every list, search and read (404) until restored (`POST …/restore`) or deleted for good (`DELETE /api/trash/notes/{id}`, or the days running out). Send If-Match with the updated_at you read to refuse deleting a note that changed meanwhile.",
        parameters: [ifMatchHeader],
        responses: {
          204: { description: "In the trash" },
          404: notFound,
          412: preconditionFailed,
        },
      },
    },
    "/api/notes/{id}/restore": {
      parameters: [idParam],
      post: {
        operationId: "restoreNote",
        summary: "Take a note out of the trash, as it was",
        responses: { 200: noteResponse("The note"), 404: error("noteNotFound: not in the trash") },
      },
    },
    "/api/notes/{id}/append": {
      parameters: [idParam],
      post: {
        operationId: "appendToNote",
        summary: "Append text to a note body on a new line (good for logs/journals)",
        parameters: [ifMatchHeader, linksParam],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["text"],
                properties: { text: { type: "string" } },
              },
            },
            "text/plain": { schema: { type: "string" } },
          },
        },
        responses: {
          200: noteResponse("Note"),
          404: notFound,
          412: preconditionFailed,
          415: unsupportedMediaType(["application/json", "text/plain"]),
        },
      },
    },
    "/api/notes/{id}/replace": {
      parameters: [idParam],
      post: {
        operationId: "replaceInNote",
        summary:
          "Exact-text edits of a note's body, in order, all or none: change a few lines of a long note without sending it whole",
        description:
          "Each edit replaces its `old` text (exact, not a pattern) by `new`, in the text the edits before it left. An old text found more than once is refused unless `replace_all` is true. If any edit fails, nothing changes; if all succeed, they are one write and one revision (if the body comes out the same, no write: no revision, and `updated_at` is kept).",
        parameters: [ifMatchHeader, linksParam],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["edits"],
            properties: {
              edits: {
                type: "array",
                minItems: 1,
                items: {
                  type: "object",
                  required: ["old", "new"],
                  properties: {
                    old: { type: "string", minLength: 1 },
                    new: { type: "string" },
                    replace_all: { type: "boolean", default: false },
                  },
                },
              },
            },
          }),
        },
        responses: {
          200: noteResponse("Note"),
          400: error("invalidBody: no edits, or one of the wrong shape (the message names it)"),
          404: notFound,
          409: error(
            "matchNotFound: an edit's old text isn't there; ambiguousMatch: it is there more than once without replace_all. The message names the edit (`edits[i]`); nothing was changed",
          ),
          412: preconditionFailed,
          413: error("noteTooLarge: the edits would make the note grow past 2 MiB"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/notes/{id}/backlinks": {
      parameters: [idParam],
      get: {
        operationId: "listBacklinks",
        summary:
          "The notes that link to this one, latest first: `[[its id]]`, or `[[its title]]` when it is the latest note with that title (see the body's dialect)",
        parameters: [ifNoneMatch],
        responses: {
          ...polledResponses("Notes", {
            type: "array",
            items: { $ref: "#/components/schemas/Note" },
          }),
          404: notFound,
        },
      },
    },
    "/api/notes/{id}/links": {
      parameters: [idParam],
      get: {
        operationId: "listLinks",
        summary:
          "The links in this note's body, in order, outside code: each with the note it names (`[[an id]]`, else the latest note with that title, as backlinks read it), or null when no note does",
        parameters: [ifNoneMatch],
        responses: {
          ...polledResponses("Links", {
            type: "array",
            items: { $ref: "#/components/schemas/ResolvedLink" },
          }),
          404: notFound,
        },
      },
    },
    "/api/notes/{id}/links/rename": {
      parameters: [idParam],
      get: {
        operationId: "previewLinkRename",
        summary:
          "The live notes whose `[[from]]` / `[[from|text]]` links `POST /api/notes/{id}/links/rename` would rewrite (empty if any live note still has `from`)",
        parameters: [
          {
            name: "from",
            in: "query",
            required: true,
            schema: { type: "string", minLength: 1 },
            description: "The note's previous title before the rename",
          },
        ],
        responses: {
          200: {
            description: "Notes that would be updated",
            ...json({ type: "array", items: { $ref: "#/components/schemas/Note" } }),
          },
          400: error("invalidParam: missing or empty `from`"),
          404: notFound,
        },
      },
      post: {
        operationId: "renameLinks",
        summary:
          "Rewrite every live note's `[[from]]` and `[[from|text]]` links to this note's current title, keeping the text, when no other live note still has `from`; each changed note gets a revision by the author who renamed",
        parameters: [ifMatchHeader],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["from"],
            properties: {
              from: { type: "string", minLength: 1 },
            },
          }),
        },
        responses: {
          200: {
            description: "The notes whose links were rewritten",
            ...json({ type: "array", items: { $ref: "#/components/schemas/Note" } }),
          },
          400: error("invalidBody: missing or empty `from`"),
          404: notFound,
          412: preconditionFailed,
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/notes/{id}/revisions": {
      parameters: [idParam],
      get: {
        operationId: "listRevisions",
        summary: "A note's history, newest first, without bodies",
        parameters: [
          { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 500 } },
          { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
        ],
        responses: {
          200: {
            description: "Revisions",
            ...json({ type: "array", items: { $ref: "#/components/schemas/Revision" } }),
          },
          404: notFound,
        },
      },
    },
    "/api/notes/{id}/revisions/{rev}": {
      parameters: [
        idParam,
        { name: "rev", in: "path", required: true, schema: { type: "integer" } },
      ],
      get: {
        operationId: "getRevision",
        summary: "One revision with its body (e.g. to restore it with PATCH)",
        responses: {
          200: { description: "Revision", ...json({ $ref: "#/components/schemas/FullRevision" }) },
          404: notFound,
        },
      },
    },
    "/api/notes/{id}/properties/{name}/history": {
      parameters: [
        idParam,
        { name: "name", in: "path", required: true, schema: { type: "string" } },
      ],
      get: {
        operationId: "getPropertyHistory",
        summary: "How a property of a note changed over its revisions",
        description:
          "A row for each revision that set, changed or cleared the property; one that leaves its value as it was (an edit of the body, a schedule moving `next:`) adds none. A row is dated by the property `date` names when the revision has a date there, else by the day it was saved in `tz`, and rows are ordered by that date. `delta` is from the value recorded before, kept when the filters leave that row out.",
        parameters: [
          {
            name: "date",
            in: "query",
            schema: { type: "string" },
            description: "A property whose date is the row's (`effective`)",
          },
          {
            name: "since",
            in: "query",
            schema: { type: "string" },
            description:
              "The first day: `YYYY-MM-DD`, or `this-week`, `this-month`, `last-month`, `this-year`",
          },
          {
            name: "until",
            in: "query",
            schema: { type: "string" },
            description: "The last day, as `since`; a range counts to its end",
          },
          { name: "author", in: "query", schema: { type: "string" } },
          {
            name: "order",
            in: "query",
            schema: { type: "string", enum: ["desc", "asc"], default: "desc" },
          },
          { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 500 } },
          tzParam,
          ifNoneMatch,
        ],
        responses: {
          ...polledResponses("The changes", {
            type: "array",
            items: { $ref: "#/components/schemas/PropertyChange" },
          }),
          400: error("invalidParam"),
          404: notFound,
        },
      },
    },
    "/api/notes/{id}/diff": {
      parameters: [idParam],
      get: {
        operationId: "diffNote",
        summary:
          "What changed between two revisions: by default the latest change. `since` shows everything changed after a time.",
        parameters: [
          {
            name: "to",
            in: "query",
            schema: { type: "integer" },
            description: "Revision id; default the latest",
          },
          {
            name: "from",
            in: "query",
            schema: { type: "integer" },
            description: "Revision id; default the one before `to`",
          },
          {
            name: "since",
            in: "query",
            schema: { type: "string", format: "date-time" },
            description:
              "Instead of `from`: compare with the note as it was at this time (e.g. when you last read it)",
          },
        ],
        responses: {
          200: { description: "Diff", ...json({ $ref: "#/components/schemas/Diff" }) },
          400: error("Bad revision id or time (invalidParam)"),
          404: notFound,
        },
      },
    },
    "/api/activity": {
      get: {
        operationId: "listActivity",
        summary: "Activity log: every write to the scratchpad, newest first",
        parameters: [
          ...activityFilters,
          { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 500 } },
          { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
          ifNoneMatch,
        ],
        responses: {
          ...polledResponses("Activity entries", {
            type: "array",
            items: { $ref: "#/components/schemas/ActivityEntry" },
          }),
          400: error("Bad since time or reviewed flag (invalidParam)"),
        },
      },
    },
    "/api/activity/count": {
      get: {
        operationId: "countActivity",
        summary: "How many entries of the activity log a query finds, every page of them",
        parameters: [...activityFilters, ifNoneMatch],
        responses: {
          ...polledResponses("Count", {
            type: "object",
            required: ["count"],
            properties: { count: { type: "integer" } },
          }),
          400: error("Bad since time or reviewed flag (invalidParam)"),
        },
      },
    },
    "/api/activity/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        operationId: "getActivity",
        summary: "One entry of the activity log, with what it changed",
        responses: {
          200: { description: "Change", ...json(activityChange) },
          404: error("No such entry (activityNotFound)"),
        },
      },
    },
    "/api/activity/reviewed": {
      post: {
        operationId: "reviewActivity",
        summary: "Mark entries of the activity log reviewed",
        description: "For the person whose scratchpad this is: an agent doesn't review its own.",
        requestBody: activityIds,
        responses: {
          200: {
            description: "The entries, newest first; one already reviewed keeps when it was",
            ...json({
              type: "object",
              required: ["reviewed"],
              properties: {
                reviewed: { type: "array", items: { $ref: "#/components/schemas/ActivityEntry" } },
              },
            }),
          },
          400: error("Bad body (invalidJson, invalidBody)"),
          404: error("No such entry; none is marked (activityNotFound)"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/activity/revert": {
      post: {
        operationId: "revertActivity",
        summary: "Undo entries of the activity log",
        description:
          "Each by its inverse, newest first, as a write by `human`, and marks those reviewed. An edit goes back to the revision before it; a created note or view goes to the trash and a deleted one comes back; a share, a pin and a view's settings are put back. One whose undoing would overwrite a later change, or that can't be undone, is left as it is and listed in `needs_hand`; the rest still go. Undoing one twice is safe.",
        requestBody: activityIds,
        responses: {
          200: {
            description: "What was undone, and what needs a hand",
            ...json({
              type: "object",
              required: ["reverted", "needs_hand"],
              properties: {
                reverted: { type: "array", items: { $ref: "#/components/schemas/ActivityEntry" } },
                needs_hand: { type: "array", items: revertConflict },
              },
            }),
          },
          400: error("Bad body (invalidJson, invalidBody)"),
          404: error("No such entry; nothing is undone (activityNotFound)"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/tags": {
      get: {
        operationId: "listTags",
        summary: "All tags with usage counts",
        parameters: [ifNoneMatch],
        responses: polledResponses("Tags", {
          type: "array",
          items: {
            type: "object",
            properties: { tag: { type: "string" }, count: { type: "integer" } },
          },
        }),
      },
    },
    "/api/properties": {
      get: {
        operationId: "listProperties",
        summary:
          "Properties in use: each name with its types, the notes using it and its most used values",
        parameters: [ifNoneMatch],
        responses: polledResponses("Properties", {
          type: "array",
          items: {
            type: "object",
            required: ["name", "types", "notes", "values"],
            properties: {
              name: { type: "string" },
              types: {
                type: "array",
                items: { enum: ["date", "number", "money", "text"] },
              },
              notes: { type: "integer" },
              values: {
                type: "array",
                items: {
                  type: "object",
                  properties: { value: { type: "string" }, count: { type: "integer" } },
                },
              },
            },
          },
        }),
      },
    },
    "/api/components": {
      get: {
        operationId: "listComponents",
        summary:
          "Available note components: TOML syntax rules, each component's fields, canonical TOML examples and sample data",
        responses: {
          200: { description: "The shared component registry", ...json(componentsSchema) },
        },
      },
    },
    "/api/components/{name}": {
      get: {
        operationId: "getComponent",
        summary: "One component's rules, fields and examples, in the shape of the whole catalog",
        parameters: [
          {
            name: "name",
            in: "path",
            required: true,
            schema: { type: "string", enum: COMPONENT_NAMES },
          },
        ],
        responses: {
          200: {
            description: "The catalog with that component alone",
            ...json(componentsSchema),
          },
          404: error("componentNotFound"),
        },
      },
    },
    "/api/components/{name}/previews": {
      get: {
        operationId: "getComponentPreviews",
        summary: "What each example of a component shows with its sample notes",
        description:
          "Made from the samples alone, never from an account's notes, as a shared note's page is. `note` is null for an example that reads no notes, such as a form.",
        parameters: [
          {
            name: "name",
            in: "path",
            required: true,
            schema: { type: "string", enum: COMPONENT_NAMES },
          },
        ],
        responses: {
          200: {
            description: "The examples, in the registry's order",
            ...json({
              type: "array",
              items: {
                type: "object",
                required: ["block", "note"],
                properties: {
                  block: { type: "string", description: "The example as it is written" },
                  note: { anyOf: [{ $ref: "#/components/schemas/SharedNote" }, { type: "null" }] },
                },
              },
            }),
          },
          404: error("componentNotFound"),
        },
      },
    },
    "/api/playground": {
      post: {
        operationId: "tryOut",
        summary: "Try a note's text and a search on sample notes; nothing is stored",
        description: `Runs in a database of its own, through the code that makes a shared note's page: no account's notes are read or changed. At most ${PLAYGROUND_LIMITS.notes} notes, ${PLAYGROUND_LIMITS.components} components and ${PLAYGROUND_LIMITS.characters} characters of JSON.`,
        parameters: [tzParam],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                anyOf: [{ required: ["body"] }, { required: ["query"] }],
                properties: {
                  body: { type: "string", description: "A note's text, with its component blocks" },
                  query: { type: "string", description: "A search to run on its own" },
                  today: {
                    type: "string",
                    format: "date",
                    description: "The day it runs as if it were; the current one without it",
                  },
                  notes: {
                    type: "array",
                    maxItems: PLAYGROUND_LIMITS.notes,
                    description:
                      "The sample notes both read, the oldest first. A title that comes again is the same note, changed a month later",
                    items: {
                      type: "object",
                      required: ["title"],
                      properties: {
                        title: { type: "string" },
                        tags: { type: "array", items: { type: "string" } },
                        body: { type: "string" },
                        parent: {
                          type: "string",
                          description: "The title of a note before it, to put it under",
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "What the text shows and the search finds",
            ...json({
              type: "object",
              required: ["found", "note", "problems"],
              properties: {
                found: {
                  type: ["array", "null"],
                  description: "The sample notes the search finds; null without one",
                  items: {
                    type: "object",
                    required: ["title", "tags"],
                    properties: {
                      title: { type: "string" },
                      tags: { type: "array", items: { type: "string" } },
                    },
                  },
                },
                note: {
                  description: "The text as a shared note is read; null without one",
                  anyOf: [{ $ref: "#/components/schemas/SharedNote" }, { type: "null" }],
                },
                problems: {
                  type: "array",
                  description:
                    "Everything wrong with the text's blocks, in its order. The other blocks still show",
                  items: { $ref: "#/components/schemas/Problem" },
                },
              },
            }),
          },
          400: error(
            "invalidBody: neither a text nor a search, a note without a title or under one that isn't before it, a day that isn't one, or over a limit; invalidParam: an unknown time zone",
          ),
          413: error("payloadTooLarge"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/docs": {
      get: {
        operationId: "listDocs",
        summary:
          "The documentation pages: how to use the scratchpad, its components, special tags and search operators",
        parameters: [
          {
            name: "q",
            in: "query",
            schema: { type: "string" },
            description: "Only the pages holding every one of these words",
          },
          docsLangParam,
        ],
        responses: {
          200: {
            description: "The pages, the best match first",
            ...json({
              type: "array",
              items: {
                type: "object",
                required: Object.keys(docsEntryFields),
                properties: docsEntryFields,
              },
            }),
          },
          400: error("invalidParam: `lang` is not a language there is"),
        },
      },
    },
    "/api/docs/{name}": {
      get: {
        operationId: "getDocsPage",
        summary: "One documentation page, in markdown",
        parameters: [
          { name: "name", in: "path", required: true, schema: { type: "string" } },
          docsLangParam,
        ],
        responses: {
          200: { description: "The page", ...json(docsPageSchema) },
          400: error("invalidParam: `lang` is not a language there is"),
          404: error("docsPageNotFound"),
        },
      },
    },
    "/api/views": {
      get: {
        operationId: "listViews",
        summary: "Views, by name",
        parameters: [ifNoneMatch],
        responses: polledResponses("Views", {
          type: "array",
          items: { $ref: "#/components/schemas/View" },
        }),
      },
      post: {
        operationId: "createView",
        summary: "Save a search under a name",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "query"],
                properties: {
                  name: { type: "string" },
                  query: { type: "string" },
                  layout,
                  options: viewOptions,
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: "Created",
            headers: locationHeader("Path of the created view (`/api/views/{id}`)"),
            ...json({ $ref: "#/components/schemas/AnsweredView" }),
          },
          400: error("Missing name or query, an unknown layout, or options of the wrong shape"),
          409: error(
            "viewExists: a view has this name; viewNameInTrash: a view in the trash has it. Never overwritten",
          ),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/views/{id}": {
      patch: {
        operationId: "updateView",
        summary: "Change a view: send only the fields that change",
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            "application/merge-patch+json": { schema: viewPatchSchema },
            "application/json": { schema: viewPatchSchema },
          },
        },
        responses: {
          200: {
            description: "The view as changed",
            ...json({ $ref: "#/components/schemas/AnsweredView" }),
          },
          400: error("An empty name or query, an unknown layout, or options of the wrong shape"),
          404: notFound,
          409: error("viewExists or viewNameInTrash: another view has this name"),
          415: unsupportedMediaType(["application/merge-patch+json", "application/json"], true),
        },
      },
      delete: {
        operationId: "deleteView",
        summary: `Move a view to the trash for ${TRASH_DAYS} days; it keeps its name there`,
        parameters: [idParam],
        responses: { 204: { description: "In the trash" }, 404: notFound },
      },
    },
    "/api/views/{id}/copy": {
      parameters: [idParam],
      post: {
        operationId: "copyView",
        summary: "Save a view again: the same search, layout and options under another name",
        description:
          'Without a `name`, the first free one of "<name> copy", "<name> copy 2", …, ignoring case, the trash\'s names included.',
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: { type: "object", properties: { name: { type: "string" } } },
            },
          },
        },
        responses: {
          201: {
            description: "The new view",
            headers: locationHeader("Path of the copied view (`/api/views/{id}`)"),
            ...json({ $ref: "#/components/schemas/AnsweredView" }),
          },
          400: error("An empty name"),
          404: error("viewNotFound: no such view, or it is in the trash"),
          409: error("viewExists or viewNameInTrash: another view has this name"),
          415: unsupportedMediaType(["application/json"]),
        },
      },
    },
    "/api/views/{id}/restore": {
      parameters: [idParam],
      post: {
        operationId: "restoreView",
        summary: "Take a view out of the trash, as it was",
        responses: {
          200: { description: "The view", ...json({ $ref: "#/components/schemas/AnsweredView" }) },
          404: error("viewNotFound: not in the trash"),
        },
      },
    },
    "/api/trash": {
      get: {
        operationId: "listTrash",
        summary: "The notes and views in the trash, the latest deleted first",
        description: `Each goes for good at \`purge_at\`, ${TRASH_DAYS} days after it was deleted.`,
        parameters: [ifNoneMatch],
        responses: polledResponses("The trash", {
          type: "object",
          required: ["days", "notes", "views"],
          properties: {
            days: { type: "integer" },
            notes: {
              type: "array",
              items: {
                type: "object",
                required: ["id", "title", "tags", "updated_at", "deleted_at", "purge_at"],
                properties: {
                  id: { type: "string" },
                  title: { type: "string" },
                  tags: { type: "array", items: { type: "string" } },
                  updated_at: { type: "string", format: "date-time" },
                  deleted_at: { type: "string", format: "date-time" },
                  purge_at: { type: "string", format: "date-time" },
                },
              },
            },
            views: {
              type: "array",
              items: {
                allOf: [
                  { $ref: "#/components/schemas/View" },
                  {
                    type: "object",
                    required: ["deleted_at", "purge_at"],
                    properties: {
                      deleted_at: { type: "string", format: "date-time" },
                      purge_at: { type: "string", format: "date-time" },
                    },
                  },
                ],
              },
            },
          },
        }),
      },
    },
    "/api/trash/notes/{id}": {
      parameters: [idParam],
      delete: {
        operationId: "purgeNote",
        summary:
          "Delete a note in the trash for good, with its history. It stays in the server's backups until they expire",
        responses: { 204: { description: "Gone" }, 404: error("noteNotFound: not in the trash") },
      },
    },
    "/api/trash/views/{id}": {
      parameters: [idParam],
      delete: {
        operationId: "purgeView",
        summary: "Delete a view in the trash for good, which frees its name",
        responses: { 204: { description: "Gone" }, 404: error("viewNotFound: not in the trash") },
      },
    },
    "/api/pins": {
      get: {
        operationId: "listPins",
        summary: `The pinned notes (at most ${MAX_PINS}), in the order they were pinned`,
        parameters: [ifNoneMatch],
        responses: polledResponses("Pinned notes", {
          type: "array",
          items: { $ref: "#/components/schemas/Note" },
        }),
      },
    },
    "/api/templates": {
      get: {
        operationId: "listTemplates",
        summary: `All live ${TEMPLATE_TAG} notes, pinned first then by title`,
        parameters: [ifNoneMatch],
        responses: polledResponses("Templates", {
          type: "array",
          items: { $ref: "#/components/schemas/Template" },
        }),
      },
    },
    "/api/recurring": {
      get: {
        operationId: "listRecurring",
        summary:
          "The recurring notes: live templates with every: and next:, soonest first, and those whose schedule makes no note, with why. Trashing the template pauses it",
        parameters: [ifNoneMatch],
        responses: polledResponses("Recurring notes", {
          type: "array",
          items: { $ref: "#/components/schemas/RecurringRule" },
        }),
      },
    },
    "/api/recurring/run": {
      post: {
        operationId: "runRecurring",
        summary:
          "Make every note that is due now (the server also does it at start and every hour). Idempotent: once next is past today, nothing more is made. At most 31 notes per rule per call, so a mistyped past date can't flood; call again for the rest. Notes are authored `schedule`",
        responses: {
          200: {
            description: "The notes made, oldest first per rule",
            ...json({
              type: "object",
              required: ["created"],
              properties: {
                created: { type: "array", items: { $ref: "#/components/schemas/Note" } },
              },
            }),
          },
        },
      },
    },
    "/api/recurring/{id}/run": {
      parameters: [idParam],
      post: {
        operationId: "runRecurringNow",
        summary:
          "Make the note this recurring note's next is for now, whatever the day, and move next on (\"Create now\"). The note is authored `schedule`; the template's revision is the caller's, of its own",
        responses: {
          200: {
            description: "The note made",
            ...json({
              type: "object",
              required: ["created"],
              properties: {
                created: { type: "array", items: { $ref: "#/components/schemas/Note" } },
              },
            }),
          },
          404: error("recurringNotFound: the note isn't a live template with every: and next:"),
          409: error("recurringTargetMissing: its into: names no live page"),
        },
      },
    },
    "/api/recurring/{id}/skip": {
      parameters: [idParam],
      post: {
        operationId: "skipRecurring",
        summary:
          "Move next one cycle on without making a note (removing next when that passes until). The revision is the caller's, of its own",
        responses: {
          200: noteResponse("The updated template note"),
          404: error("recurringNotFound: the note isn't a live template with every: and next:"),
        },
      },
    },
    "/api/spaces": {
      get: {
        operationId: "listSpaces",
        summary: `All live ${SPACE_TAG} notes, ordered pinned first then latest descendant activity`,
        parameters: [ifNoneMatch],
        responses: polledResponses("Spaces", {
          type: "array",
          items: { $ref: "#/components/schemas/Space" },
        }),
      },
    },
    "/api/onboarding": {
      get: {
        operationId: "getOnboarding",
        summary: "The checklist of a new account: its steps, and whether it is closed",
        parameters: [ifNoneMatch],
        responses: polledResponses("The checklist", onboardingSchema),
      },
      patch: {
        operationId: "updateOnboarding",
        summary: "Close or reopen the checklist, or report a step no write shows",
        requestBody: {
          required: true,
          ...json({
            type: "object",
            minProperties: 1,
            properties: {
              dismissed: {
                type: "boolean",
                description: "`false` reopens it, its finished steps kept, or starts one",
              },
              done: {
                type: "array",
                items: { type: "string", enum: REPORTED_STEPS },
                description: "Steps the person just took in the app: a link followed, a search run",
              },
            },
          }),
        },
        responses: {
          200: { description: "The checklist now", ...json(onboardingSchema) },
          400: error("invalidBody: neither field, or one with the wrong shape"),
          415: unsupportedMediaType(["application/json"], true),
        },
      },
    },
    "/api/onboarding/starter": {
      post: {
        operationId: "addStarterNotes",
        summary:
          "Add the starter notes, a Space of short notes to try the app in. One that is there already stays as it is, so a repeated request changes nothing",
        parameters: [starterLangParam],
        responses: {
          200: {
            description: "Every starter note, `created` on those made now",
            ...json({
              type: "object",
              required: ["notes"],
              properties: {
                notes: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["name", "id", "title", "created"],
                    properties: {
                      name: { type: "string", enum: STARTER_NAMES },
                      id: { type: "string" },
                      title: { type: "string" },
                      created: { type: "boolean" },
                    },
                  },
                },
              },
            }),
          },
          400: error("invalidParam: `lang` is not a language there is"),
        },
      },
    },
    "/api/pins/{id}": {
      parameters: [idParam],
      put: {
        operationId: "pinNote",
        summary:
          "Pin a note to the home page. Pinning doesn't change the note: not its updated_at, not its history",
        responses: {
          204: { description: "Pinned (or already was)" },
          404: notFound,
          409: error(`${MAX_PINS} notes are pinned already (pinLimit)`),
        },
      },
      delete: {
        operationId: "unpinNote",
        summary: "Unpin a note",
        responses: { 204: { description: "Unpinned (or wasn't pinned)" }, 404: notFound },
      },
    },
    "/api/notes/{id}/share": {
      parameters: [idParam],
      get: {
        operationId: "sharePreview",
        summary:
          "The note's share link, if any, and the notes its embedded views show and it links to now",
        parameters: [tzParam],
        responses: {
          200: {
            description:
              "Its link (null when not shared), and what sharing with `embeds` and `links` would add",
            ...json({
              type: "object",
              required: ["share", "embedded", "linked"],
              properties: {
                share: { oneOf: [{ $ref: "#/components/schemas/Share" }, { type: "null" }] },
                embedded: shareCandidates,
                linked: shareCandidates,
              },
            }),
          },
          400: error("invalidParam"),
          404: notFound,
        },
      },
      post: {
        operationId: "shareNote",
        summary:
          "Make a read-only link anyone can open without the token. Ask the user first: the note becomes public to whoever has the link",
        description:
          "One link per note: sharing again answers the same one. With `embeds: true`, each note its embedded views (`pad-view`) show now is shared too, and with `links: true` each note it links to (`[[…]]`), brought in by this one (`via`), unless it is shared already. The link shows the note as it is now, until it is revoked or the note deleted. Doesn't change the note.",
        parameters: [tzParam],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  embeds: {
                    type: "boolean",
                    default: false,
                    description: "Also share the notes its embedded views show",
                  },
                  links: {
                    type: "boolean",
                    default: false,
                    description: "Also share the notes it links to with `[[…]]`",
                  },
                },
              },
            },
          },
        },
        responses: {
          200: shareResult("Already shared: the same link"),
          201: shareResult(
            "Shared: a new link",
            locationHeader("Path of the note's share (`/api/notes/{id}/share`)"),
          ),
          400: error("invalidJson, invalidBody or invalidParam"),
          404: notFound,
          415: unsupportedMediaType(["application/json"]),
        },
      },
      delete: {
        operationId: "unshareNote",
        summary:
          "Revoke the note's link, and those it brought in (`via`). Re-sharing makes a new link",
        responses: { 204: { description: "Revoked (or wasn't shared)" }, 404: notFound },
      },
    },
    "/api/notes/{id}/share/renew": {
      parameters: [idParam],
      post: {
        operationId: "renewShare",
        summary: "Give the note's link a new secret: the old link stops working at once",
        description:
          "Use it for a link that leaked, or one made with its secret in the path (`/s/<token>`). The links of the notes it brought in don't change. Each call makes another link, so a retry ends the one before.",
        responses: {
          200: { description: "The new link", ...json({ $ref: "#/components/schemas/Share" }) },
          404: error("noteNotFound, or shareNotFound: the note has no link to renew"),
        },
      },
    },
    "/api/shares": {
      get: {
        operationId: "listShares",
        summary: "Every shared note's link, in the order shared",
        parameters: [ifNoneMatch],
        responses: polledResponses("Shares", {
          type: "array",
          items: { $ref: "#/components/schemas/Share" },
        }),
      },
    },
    "/api/shared/note": {
      get: {
        operationId: "readShared",
        summary: "A shared note, for anyone holding its link: no token needed",
        description:
          "What the page `/s#<token>` shows. A `tz` the server doesn't know reads as UTC. Answered with `Cache-Control: no-store`, so a revoked link stops working everywhere at once.",
        security: [{}],
        parameters: [linkHeader, tzParam],
        responses: {
          200: {
            description: "The note as it is now",
            ...json({ $ref: "#/components/schemas/SharedNote" }),
          },
          404: error("shareNotFound: revoked, the note deleted, or never a link"),
        },
      },
    },
    "/api/shared/{token}": {
      get: {
        operationId: "readSharedByAddress",
        deprecated: true,
        summary: "A shared note, for anyone holding its link: no token needed",
        description:
          "As `GET /api/shared/note`, which takes the secret in a header: here it is in the address, which a host may log",
        security: [{}],
        parameters: [linkTokenParam, tzParam],
        responses: {
          200: {
            description: "The note as it is now",
            ...json({ $ref: "#/components/schemas/SharedNote" }),
          },
          404: error("shareNotFound: revoked, the note deleted, or never a link"),
        },
      },
    },
    "/api/export": {
      get: {
        operationId: "exportNotes",
        summary:
          "Download the archive: every matching note (not a page) with its history, plus views and pins",
        description:
          "Without filters the archive holds everything. With filters it holds only the matching notes (and the pins on them): views are the user's own setup, not part of a subset. Answers with `Content-Disposition: attachment`.",
        parameters: [
          ...listFilters,
          {
            name: "history",
            in: "query",
            schema: { type: "boolean", default: true },
            description: "`false` leaves each note's revisions out, for a smaller file",
          },
          {
            name: "deleted",
            in: "query",
            schema: { type: "boolean", default: false },
            description:
              "`true` adds the trash: each note and view in it with `deleted_at`, and every note under its page as stored",
          },
        ],
        responses: {
          200: {
            description: "The archive",
            ...json({ $ref: "#/components/schemas/ExportArchive" }),
          },
          400: error("invalidParam"),
        },
      },
    },
    "/api/import": {
      get: {
        operationId: "importLimits",
        summary:
          "What an import may send: the archive versions this server reads, and the most bytes",
        responses: {
          200: {
            description: "Limits",
            ...json({
              type: "object",
              required: ["formats", "max_bytes"],
              properties: {
                formats: { type: "array", items: { type: "integer" } },
                max_bytes: { type: "integer", description: "Set by the server's operator" },
              },
            }),
          },
        },
      },
      post: {
        operationId: "importNotes",
        summary: "Import an archive (version 2) or a bare array of notes (version 1)",
        description:
          "Synchronous. A note whose id exists is skipped and left as it is, so importing the same file twice changes nothing. Each note goes in with its revisions, dates and author as the archive has them (the sender's author where it names none), in one transaction: an import can set any author, since authors are display names and are never mapped to accounts. A bad item fails alone and is listed in `failed`; an archive from a newer version is refused whole.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                oneOf: [
                  { $ref: "#/components/schemas/ExportArchive" },
                  { type: "array", items: { $ref: "#/components/schemas/Note" } },
                ],
              },
            },
          },
        },
        responses: {
          200: { description: "Imported", ...json({ $ref: "#/components/schemas/ImportResult" }) },
          400: error("invalidJson or invalidImport"),
          413: error("payloadTooLarge: over the server's limit (see GET)"),
          415: unsupportedMediaType(["application/json"]),
          422: error("unsupportedFormat: an archive newer than this server reads"),
        },
      },
    },
    "/api/backups": {
      get: {
        operationId: "listBackups",
        summary:
          "Your own backups in the server's bucket, newest first, and the rule they are kept by",
        description:
          "With a bucket configured (`PAD_BACKUP_BUCKET`), the server writes each user's whole export (`GET /api/export`, history included) every `every_hours`, gzipped, and deletes what `keep` no longer keeps. Returns only the signed-in user's own per-user backups (never other users'). Restore one by importing it into any deployment (docs/backups.md).",
        responses: {
          200: {
            description: "Backups",
            ...json({
              type: "object",
              required: ["enabled", "every_hours", "keep", "backups"],
              properties: {
                enabled: { type: "boolean", description: "false: no bucket, so no backups" },
                every_hours: { type: "number" },
                keep: { type: "string", description: "The retention rule, in words" },
                backups: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["name", "taken_at", "bytes"],
                    properties: {
                      name: {
                        type: "string",
                        example: "pad-owner-2026-12-01T03-00-00-000Z.json.gz",
                      },
                      taken_at: { type: "string", format: "date-time" },
                      bytes: { type: "integer", description: "Gzipped" },
                    },
                  },
                },
              },
            }),
          },
          502: error("backupsUnavailable: the bucket didn't answer"),
        },
      },
      post: {
        operationId: "runBackup",
        summary: "Trigger a backup snapshot of all users now",
        description:
          "Writes a per-user backup archive for every user and prunes stale backups. Protected by a single-flight lock and a 60-second cooldown. Returns only aggregate counts, never other users' filenames, IDs, or contents.",
        responses: {
          201: {
            description: "Backup taken",
            headers: {
              Location: {
                description: "The backups collection (`/api/backups`)",
                schema: { type: "string" },
              },
            },
            ...json({
              type: "object",
              required: ["taken_at", "count", "bytes", "pruned"],
              properties: {
                taken_at: { type: "string", format: "date-time" },
                count: { type: "integer", description: "Number of user backups written" },
                bytes: { type: "integer", description: "Total gzipped bytes written" },
                pruned: { type: "integer", description: "Expired backup objects removed" },
              },
            }),
          },
          429: error("tooManyRequests: a backup is running or inside the cooldown window"),
          502: error("backupsUnavailable: the bucket didn't answer"),
          503: error("backupsDisabled: no backup bucket is configured"),
        },
      },
    },
    "/api/backups/{name}": {
      get: {
        operationId: "getBackup",
        summary: "Download one of your own backups: the export archive, gzipped",
        parameters: [{ name: "name", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          200: {
            description: "The archive, gzipped; `gunzip` it and `pad import` it",
            content: { "application/gzip": { schema: { type: "string", format: "binary" } } },
          },
          404: error("backupNotFound"),
          502: error("backupsUnavailable: the bucket didn't answer"),
        },
      },
    },
    "/api/health": {
      get: {
        operationId: "health",
        summary:
          "Health check: reads the database, so it fails while the database can't answer. Says which build is running",
        security: [{}],
        responses: {
          200: {
            description: "OK",
            ...json({
              type: "object",
              required: ["ok", "version"],
              properties: {
                ok: { type: "boolean", const: true },
                version: {
                  type: "string",
                  description:
                    "The commit the server was built from, its first seven characters; `dev` when run from source",
                },
              },
            }),
          },
          503: { description: "The database is not reachable (error: unavailable)" },
        },
      },
    },
  },
};
