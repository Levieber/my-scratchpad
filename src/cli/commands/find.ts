// Finding notes: search, tags and views.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { describedApart, keptApart } from "@/cli/apart";
import {
  author,
  caller,
  client as clientFlag,
  limit,
  parent,
  space,
  tag,
  tz,
  words,
} from "@/cli/flags";
import { line } from "@/cli/format";
import { pad, out, outList, outSaved, tell, tellSearch, reported, usage } from "@/cli/root";
import { ApiError, Client, type ListParams } from "@/client/client";
import { formatResult, inputParams } from "@/modules/formulas/domain/formula";
import { TRASH_DAYS } from "@/modules/notes/domain/trash";
import { timeZoneFor } from "@/modules/search/domain/query";
import { LIST_LIMIT, LIST_MOST } from "@/modules/search/domain/search-filters";
import { isObject, LAYOUT_KEYS, readFormulaLines } from "@/modules/views/domain/layouts";
import { optionOf, readNoteSort, sortOfOption, sortText } from "@/modules/views/domain/sorting";
import type { ListedNote, View } from "@/shared/domain/domain";

const findView = Effect.fn(function* (name: string) {
  const views = yield* (yield* Client).views();
  const view = views.find((v) => v.name.toLowerCase() === name.toLowerCase());
  if (!view) return yield* new ApiError({ status: 404, message: `No saved view named "${name}".` });
  return view;
});

const formulaFlag = Flag.String("formula").pipe(
  Flag.withDescription(
    "A value computed for each note, 'name = expression' (e.g. 'days_left = days(today(), due)'); repeat it",
  ),
  Flag.atLeast(0),
);
const inputFlag = Flag.String("input").pipe(
  Flag.withDescription("A value the formulas read, 'name=value' (e.g. usd_brl=5.40); repeat it"),
  Flag.atLeast(0),
);

/**
 * Up to `most` notes, over as many answers as that takes, and whether the last one was full: a note
 * that moves between two answers leaves fewer than `most` with more to read. The number is always
 * sent, so that a full answer is known by its length whatever a server has as its own.
 */
const listUpTo = Effect.fn(function* (most: number, search: ListParams) {
  const client = yield* Client;
  // By id: a note that changes meanwhile can move on to the next answer.
  const found = new Map<string, ListedNote>();
  for (let offset = 0; ; offset += LIST_MOST) {
    const size = Math.min(most - offset, LIST_MOST);
    const page = yield* client.list({ ...search, limit: size, ...(offset && { offset }) });
    for (const note of page) found.set(note.id, note);
    const full = page.length >= size;
    if (!full || offset + size >= most) return { notes: [...found.values()], full };
  }
});

/** Says that a full list isn't all there is; `counted` is missing when the server couldn't say. */
const tellCut = (printed: number, counted: Option.Option<{ count: number }>) =>
  Option.match(counted, {
    onNone: () => tell(`${printed} notes, and there may be more: --limit <number> shows more.`),
    onSome: ({ count }) =>
      count > printed
        ? tell(`${printed} of ${count} notes: --limit ${count} shows them all.`)
        : Effect.void,
  });

export const ls = Command.make(
  "ls",
  {
    query: words("query"),
    tag,
    author,
    client: clientFlag,
    caller,
    parent,
    space,
    pages: Flag.Boolean("pages").pipe(
      Flag.withDescription("Only the pages: notes with a note under them"),
      Flag.withDefault(false),
    ),
    records: Flag.Boolean("records").pipe(
      Flag.withDescription(
        "Include the notes under a kind:records page, which a plain listing leaves out",
      ),
      Flag.withDefault(false),
    ),
    limit: limit.pipe(Flag.withDescription(`How many at most (default: ${LIST_LIMIT})`)),
    tz,
    sort: Flag.String("sort").pipe(
      Flag.withDescription(
        "By a column (title, tags, author, progress, updated) or a property: due, or -due for descending (--sort=-due); abs(amount) by magnitude; notes without a property come last. Default: a view's own order, else the latest updated",
      ),
      Flag.optional,
    ),
    formula: formulaFlag,
    input: inputFlag,
    count: Flag.Boolean("count").pipe(
      Flag.withDescription("Print how many notes the search finds (every page), not the notes"),
      Flag.withDefault(false),
    ),
    ids: Flag.Boolean("ids").pipe(
      Flag.withDescription("Print only the ids, one per line, for a command that takes several"),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(
    function* (a) {
      // `@name` stands for a view's query, so it can be combined with more words.
      const expanded = yield* Effect.forEach(
        a.query,
        (word): Effect.Effect<{ text: string; view?: View }, ApiError, Client> =>
          word.startsWith("@")
            ? Effect.map(findView(word.slice(1)), (view) => ({ text: view.query, view }))
            : Effect.succeed({ text: word }),
      );
      const queryWords = expanded.map((w) => w.text);
      // A view's formulas come with it; `--formula` adds to them and `--input` gives the
      // values they read, so every client shows the same numbers.
      const views = expanded.flatMap((w) => (w.view ? [w.view] : []));
      const formula = [
        ...views.flatMap((v) => readFormulaLines(v.options["formulas"])),
        ...a.formula,
      ];
      const input = inputParams([], a.input);
      // The first view that has an order gives it; `--sort` is the person's own, and wins.
      const viewSort = expanded.flatMap((w) => sortOfOption(w.view?.options["sort"]) ?? [])[0];
      const search = {
        q: queryWords.join(" ") || undefined,
        tag: a.tag,
        author: Option.getOrUndefined(a.author),
        client: Option.getOrUndefined(a.client),
        caller: Option.getOrUndefined(a.caller),
        model: Option.getOrUndefined((yield* pad).model),
        parent: Option.getOrUndefined(a.parent),
        space: Option.getOrUndefined(a.space),
        // Left out unless asked, so the address stays as it was for every other search.
        pages: a.pages || undefined,
        records: a.records || undefined,
        tz: Option.getOrUndefined(a.tz) || timeZoneFor(queryWords.join(" "), undefined, formula),
      };
      yield* tellSearch(search.q);
      const client = yield* Client;
      if (a.count) {
        const counted = yield* client.count(search);
        yield* out(counted, () => String(counted.count));
      } else {
        const most = Option.getOrElse(a.limit, () => LIST_LIMIT);
        const { notes, full } = yield* listUpTo(most, {
          ...search,
          sort: Option.getOrUndefined(a.sort) ?? (viewSort && sortText(viewSort)),
          ...(formula.length && { formula, input }),
        });
        const found = a.ids ? notes.map((note) => note.id) : notes;
        yield* outList(found, notes.map(a.ids ? (note) => note.id : line), "(no notes)");
        if (full && !(yield* pad).json)
          yield* tellCut(notes.length, yield* Effect.option(client.count(search)));
      }
      return undefined;
    },
    keptApart("ls"),
    reported,
  ),
).pipe(Command.withAlias("list"), describedApart("ls", "List / search; `@<view>` runs a view"));

export const totals = Command.make(
  "totals",
  {
    query: words("query"),
    formula: formulaFlag,
    input: inputFlag,
    total: Flag.String("total").pipe(
      Flag.withAlias("T"),
      Flag.withDescription(
        "A total as 'Name = formula', e.g. 'Spent = abs(sum(amount))'; repeat it for each",
      ),
      Flag.atLeast(1),
    ),
    group: Flag.String("group").pipe(
      Flag.withDescription("A prefix ending in : (category:), or month:<date property>"),
      Flag.optional,
    ),
    sort: Flag.String("sort").pipe(
      Flag.withDescription("The order a total over a running_sum formula adds up in: date"),
      Flag.optional,
    ),
    tz,
  },
  Effect.fn(function* (a) {
    const q = a.query.join(" ") || undefined;
    yield* tellSearch(q);
    const answer = yield* (yield* Client).totals({
      q,
      total: a.total,
      ...(a.formula.length && { formula: a.formula }),
      ...(a.input.length && { input: a.input }),
      group: Option.getOrUndefined(a.group),
      sort: Option.getOrUndefined(a.sort),
      tz:
        Option.getOrUndefined(a.tz) || timeZoneFor(q ?? "", undefined, [...a.formula, ...a.total]),
    });
    const show = (rows: typeof answer.totals) =>
      rows.map((t) => `${t.name}: ${formatResult(t.value)}`).join("  ·  ");
    yield* out(answer, () =>
      [
        show(answer.totals),
        ...answer.groups.map((g) => `${g.key ?? "(none)"}  ${show(g.totals)}`),
      ].join("\n"),
    );
  }, reported),
).pipe(
  Command.withDescription(
    "Totals of a search from formulas (--total 'Spent = abs(sum(amount))'), overall and per --group",
  ),
);

export const tags = Command.make(
  "tags",
  {},
  Effect.fn(function* () {
    const all = yield* (yield* Client).tags();
    yield* outList(
      all,
      all.map((t) => `#${t.tag} (${t.count})`),
      "(no tags)",
    );
  }, reported),
).pipe(Command.withDescription("List tags"));

export const properties = Command.make(
  "properties",
  {},
  Effect.fn(function* () {
    const all = yield* (yield* Client).properties();
    yield* outList(
      all,
      all.map(
        (p) =>
          `${p.name} (${p.types.join("/")}, ${p.notes} notes)${p.values.length ? `: ${p.values.map((v) => v.value).join(", ")}` : ""}`,
      ),
      "(no properties)",
    );
  }, reported),
).pipe(Command.withDescription("List properties: each name, its types, its notes and values"));

// The terminal shows every view as a list (`pad ls @name`); the layout is said, not drawn.
const shownAs = (v: View) => (v.layout ? `  [${v.layout}]` : "");
const viewLine = (v: View) => `@${v.name}  ${v.query}${shownAs(v)}`;
const savedLine = (v: View) => `saved ${v.name}: ${v.query}${shownAs(v)}`;

const layout = Flag.Literals("layout", LAYOUT_KEYS).pipe(
  Flag.withDescription("How the app shows it; default: each device's own choice"),
  Flag.optional,
);

// `none` sends null: the layout goes back to each device's choice, as the PWA and MCP can do.
const newLayout = Flag.Literals("layout", [...LAYOUT_KEYS, "none"]).pipe(
  Flag.withDescription("How the app shows it; none: each device's own choice"),
  Flag.optional,
);

const options = Flag.String("options").pipe(
  Flag.withDescription(
    `Its layouts' options as JSON, merged into the view's (RFC 7396: null removes a key; a groupBy with its "by" replaces the view's), e.g. '{"groupBy":{"hideNone":true}}' or '{"groups":{"doing":{"limit":2}},"rowsBy":"space"}' or '{"properties":["date","amount"],"highlight":[{"when":"due<today","tone":"danger","label":"overdue"}]}'`,
  ),
  Flag.optional,
);

const sortFlag = (what: string) =>
  Flag.String("sort").pipe(
    Flag.withDescription(
      `The order ${what}: a column (title, tags, author, progress, updated) or a property, with - before it for descending (--sort=-due), or abs(amount) for the magnitude of a number or money${what === "to" ? "; none takes it away" : ""}`,
    ),
    Flag.optional,
  );

/**
 * \`--options\` with \`--sort\` in it: the order is the view's \`options.sort\`, \`none\` removing it. A
 * name that is no sort is a usage error here, before the API says the same.
 */
const withSort = (patch: Record<string, unknown> | undefined, sort: Option.Option<string>) =>
  Effect.gen(function* () {
    if (Option.isNone(sort)) return patch;
    if (sort.value === "none") return { ...patch, sort: null };
    const read = readNoteSort(sort.value);
    if (!read) return yield* usage(`--sort is not a column or property: ${sort.value}`);
    return { ...patch, sort: optionOf(read) };
  });

/** `--options` as the object the API merges, or a usage error; the API checks what is in it. */
const readOptions = (text: Option.Option<string>) =>
  Effect.gen(function* () {
    if (Option.isNone(text)) return undefined;
    const parsed: unknown = yield* Effect.try({
      try: () => JSON.parse(text.value),
      catch: () => usage(`--options is not JSON: ${text.value}`),
    });
    if (!isObject(parsed)) return yield* usage("--options must be a JSON object");
    return parsed;
  });

export const views = Command.make(
  "views",
  {},
  Effect.fn(function* () {
    const all = yield* (yield* Client).views();
    yield* outList(all, all.map(viewLine), "(no views)");
  }, reported),
).pipe(
  Command.withDescription("List, save, rename or delete views"),
  Command.withSubcommands([
    Command.make(
      "add",
      {
        name: Argument.String("name"),
        query: Argument.String("query").pipe(Argument.atLeast(1)),
        layout,
        options,
        sort: sortFlag("it has"),
      },
      Effect.fn(function* (a) {
        const v = yield* (yield* Client).createView({
          name: a.name,
          query: a.query.join(" "),
          layout: Option.getOrUndefined(a.layout),
          options: yield* withSort(yield* readOptions(a.options), a.sort),
        });
        yield* outSaved(v, () => savedLine(v));
      }, reported),
    ).pipe(Command.withDescription("Save a search")),
    Command.make(
      "set",
      {
        name: Argument.String("name"),
        query: Flag.String("query").pipe(Flag.withDescription("Its new search"), Flag.optional),
        layout: newLayout,
        options,
        sort: sortFlag("to"),
      },
      Effect.fn(function* (a) {
        const patch = yield* withSort(yield* readOptions(a.options), a.sort);
        if (Option.isNone(a.query) && Option.isNone(a.layout) && !patch)
          yield* usage("Nothing to change: give --query, --layout, --sort or --options");
        const view = yield* findView(a.name);
        const chosen = Option.getOrUndefined(a.layout);
        const v = yield* (yield* Client).updateView(view.id, {
          query: Option.getOrUndefined(a.query),
          layout: chosen === "none" ? null : chosen,
          options: patch,
        });
        yield* outSaved(v, () => savedLine(v));
      }, reported),
    ).pipe(
      Command.withDescription(
        "Change a view's query, layout, order or layout options; only what is given changes",
      ),
    ),
    Command.make(
      "copy",
      { name: Argument.String("name"), to: Argument.String("new-name").pipe(Argument.optional) },
      Effect.fn(function* (a) {
        const view = yield* findView(a.name);
        const v = yield* (yield* Client).copyView(view.id, Option.getOrUndefined(a.to));
        yield* outSaved(v, () => savedLine(v));
      }, reported),
    ).pipe(
      Command.withDescription(
        'Save a search again under another name; without one, the first free "<name> copy"',
      ),
    ),
    Command.make(
      "rm",
      { name: Argument.String("name") },
      Effect.fn(function* (a) {
        const view = yield* findView(a.name);
        yield* (yield* Client).deleteView(view.id);
        yield* out(
          { deleted: view.name, trash: true },
          () =>
            `moved ${view.name} to the trash for ${TRASH_DAYS} days (pad trash restore "${view.name}" brings it back)`,
        );
      }, reported),
    ).pipe(
      Command.withAlias("delete"),
      Command.withDescription(`Delete a view: to the trash for ${TRASH_DAYS} days`),
    ),
    Command.make(
      "rename",
      { name: Argument.String("name"), to: Argument.String("new-name") },
      Effect.fn(function* (a) {
        const view = yield* findView(a.name);
        const renamed = yield* (yield* Client).updateView(view.id, { name: a.to });
        yield* outSaved(renamed, () => `renamed ${view.name} to ${renamed.name}`);
      }, reported),
    ).pipe(Command.withDescription("Rename a view; a name another view has is refused")),
  ]),
);
