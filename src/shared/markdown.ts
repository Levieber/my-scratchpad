// The markdown a note body is written in, stated once for the API's documents (openapi.ts,
// llms.ts) and the PWA. The body is stored and returned byte for byte; this says how it is read.
//
// New syntax is additive only: each pad extension gets the next dialect version, reads as plain
// text wherever it isn't understood, and changing what existing syntax means is a breaking change.

/** Pad's own syntax beyond CommonMark and GFM, oldest first. */
export const PAD_EXTENSIONS: readonly { since: number; syntax: string; meaning: string }[] = [
  {
    since: 2,
    syntax: "[[Note title]]",
    meaning:
      "a link to another note by its title (ignoring case; the latest updated if two share it) or by its id, as `[[id]]`; `[[target|text]]` reads as text; inside code it is text",
  },
  {
    since: 3,
    syntax: "```pad-view",
    meaning:
      "a fenced block that shows a search's notes live: `query: <search>` or `view: <saved view's name>`, then optionally `layout: list|grid` and `limit: <n>` (default 10, at most 50), one `key: value` per line; versioned on the fence (`pad-view v2`); elsewhere it is a code block",
  },
  {
    since: 4,
    syntax: "```pad-view group: columns:",
    meaning:
      "in a `pad-view` block, `layout:` takes every layout (list, grid, table, board, pages), shown as the app's own; a board's columns come from `group: <tag prefix>` (such as `status:`), `group: tags` or `group: checklist`, with `columns: a, b, c` naming the prefix's values or the tags, in order, over the saved view's; the note holding the block is never among its notes",
  },
  {
    since: 5,
    syntax: "```pad-view none: sort:",
    meaning:
      "in a `pad-view` block, `none: hide` (or `show`) leaves out (or shows) a board's column for notes in none of its columns, and `sort: <column> [desc]` orders a table by one of title, tags, author, progress, updated (and kind, until v6), each over the saved view's",
  },
  {
    since: 6,
    syntax: "```pad-view rows: limit: latest:",
    meaning:
      "in a `pad-view` block, `layout: sections` shows a board's groups stacked as lists; `rows: space` gives a board one row per Space (`rows: none` takes its view's away); `limit: <group>=<n>` (beside the block's own `limit: <n>`, comma separated) marks a group holding more than n, never refusing it; `latest: <group>=<n>` shows only a group's n latest updated notes, with a link to the rest; each over the saved view's",
  },
  {
    since: 7,
    syntax: "```pad-view / ```pad-stat / ```pad-row",
    meaning:
      'TOML component blocks from the shared component registry (`GET /api/components`): `pad-view` (notes of a search or saved view in TOML by default; legacy v1 `key: value` blocks keep working), `pad-stat` (a `label` and the count of a `query`), and `pad-row` (components side by side as `[[items]]`, stacked on phones); `#` starts a TOML comment so values containing `#` must be quoted (`query = "#todo"`); unknown components or newer explicit versions (`vN`) render as code blocks',
  },
  {
    since: 8,
    syntax: "```pad-view properties = [...] table_columns = [...] [[highlight]]",
    meaning:
      'in a TOML `pad-view` block, `properties = ["date", "amount"]` lists the properties its view shows, in order (a column each in a table, a labelled value on cards and rows), `table_columns = ["updated"]` keeps a table to those fixed columns (the title always shows), and `[[highlight]]` rules (`when = "due<today"`, `tone = "danger"`, `"warning"` or `"success"`, `label = "overdue"`, optionally `style = "text"` and `icon = "check"`) highlight a property value by a comparison as search writes it (the first rule met wins; the property shows even when not listed; notes in a "done" group are skipped); each over the saved view\'s',
  },
  {
    since: 9,
    syntax: '```pad-total / totals = [...] group = "month(<property>)" tz = "<IANA zone>"',
    meaning:
      'formulas (the `formulas` page): in a TOML `pad-view` block, `totals = ["Spent = abs(sum(amount))"]` shows totals over every note its search finds (a table\'s footer, a board column\'s or section\'s header), `group = "month(date)"` groups by the months of a date property, and `tz = "America/Sao_Paulo"` fixes the zone relative dates are read in; the new `pad-total` component (`query`, `total`, optional `group`, `tz`, `label`) is a card of one total, shared pages counting only shared notes; each over the saved view\'s',
  },
  {
    since: 10,
    syntax: "```pad-form",
    meaning:
      "a TOML form in a note (`into`, `tags`, `title`, `button`, and a `[[field]]` for each question: `name`, `label`, `type` of text, long, number, money, date, choice or email, `required`, `default`, `choices`) that turns each submission into a new note: number, money, date, choice and email answers become property tags (`amount:brl-42.50`), text and long answers go into the body as `**Label:** value` lines; on a shared page it reads as a code block",
  },
  {
    since: 11,
    syntax: "```pad-view v2 sort =",
    meaning:
      'in a TOML `pad-view` component, `sort = "<name> [desc]"` orders its notes in any layout by a table column or a property (`due`, or `abs(amount)` for the magnitude of a number or money), over every match and over the saved view\'s',
  },
  {
    since: 12,
    syntax: "```pad-view v2 formulas = [...], ```pad-input",
    meaning:
      'in a TOML `pad-view` component, `formulas = ["days_left = days(today(), due)"]` are values computed for each note (the `formulas` page): a formula reads properties, the note\'s inputs and earlier formulas, shows as a column or card value when `properties` names it, can be sorted on, and a total can aggregate it (`sum(days_left)`); they replace the saved view\'s; a `pad-input` component (`name`, `label`, `kind` number, money, date or text, `value`; also an item of a `pad-row`) is an input of the whole note that every view and total in it reads, and a highlight rule may be a formula: `when = "= amount_brl > alert"` with `on = "amount_brl"`; a `pad-progress` component (`label`, `query`, `current`, `target`, optional `tz`) is a bar of a current total against a target (a value or a formula), with both figures and the percentage, shared pages counting only shared notes',
  },
  {
    since: 13,
    syntax: "```pad-history",
    meaning:
      "a `pad-history` component (`property`, optional `from`, `date`, `since`, `until`, `author`, `limit`, `order`, `tz`, `label`; also an item of a `pad-row`) is a table of how one property changed over a note's revisions, with each value's date, change and author; shared pages show it only for a shared note, without authors",
  },
  {
    since: 14,
    syntax: "```pad-chart",
    meaning:
      "a `pad-chart` component (`query`, `total`, `group`, or `property` with optional `from`, `date`, `since`, `until`; optional `kind` bar or line, `tz`, `label`; also an item of a `pad-row`) draws bars or a line over the groups of a total or over how one property changed, one chart for each currency, with a table of the figures; shared pages count only shared notes",
  },
];

export const DIALECT_VERSION = 14;

export const DIALECT = [
  `Markdown, dialect v${DIALECT_VERSION}: CommonMark, plus GFM task lists (\`- [ ]\`, \`- [x]\`), tables, strikethrough and autolinks.`,
  PAD_EXTENSIONS.length
    ? `Pad extensions: ${PAD_EXTENSIONS.map((e) => `\`${e.syntax}\` (${e.meaning}, v${e.since})`).join("; ")}.`
    : "No pad extensions yet.",
  "Raw HTML is shown as text, never rendered.",
  "Bodies are stored and returned byte for byte; nothing rewrites them on save.",
].join(" ");
