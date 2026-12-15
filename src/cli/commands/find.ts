// Finding notes: search, tags and saved searches.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { author, limit, parent, space, tag, tz, words } from "@/cli/flags";
import { line } from "@/cli/format";
import { out, reported, usage } from "@/cli/root";
import { ApiError, Client } from "@/client/client";
import type { View } from "@/shared/domain";
import { formatResult } from "@/shared/formula";
import { isObject, LAYOUT_KEYS } from "@/shared/layouts";
import { timeZoneFor } from "@/shared/query";
import { TRASH_DAYS } from "@/shared/trash";

const findView = Effect.fn(function* (name: string) {
  const views = yield* (yield* Client).views();
  const view = views.find((v) => v.name.toLowerCase() === name.toLowerCase());
  if (!view) return yield* new ApiError({ status: 404, message: `No saved view named "${name}".` });
  return view;
});

export const ls = Command.make(
  "ls",
  {
    query: words("query"),
    tag,
    author,
    parent,
    space,
    pages: Flag.Boolean("pages").pipe(
      Flag.withDescription("Only the pages: notes with a note under them"),
      Flag.withDefault(false),
    ),
    limit,
    tz,
    sort: Flag.String("sort").pipe(
      Flag.withDescription(
        "By a property: due, or -due for descending (--sort=-due); abs(amount) by magnitude; notes without it come last",
      ),
      Flag.optional,
    ),
    count: Flag.Boolean("count").pipe(
      Flag.withDescription("Print how many notes the search finds (every page), not the notes"),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    // `@name` stands for a saved search's query, so it can be combined with more words.
    const expanded = yield* Effect.forEach(a.query, (word) =>
      word.startsWith("@")
        ? Effect.map(findView(word.slice(1)), (v) => v.query)
        : Effect.succeed(word),
    );
    const search = {
      q: expanded.join(" ") || undefined,
      tag: a.tag,
      author: Option.getOrUndefined(a.author),
      parent: Option.getOrUndefined(a.parent),
      space: Option.getOrUndefined(a.space),
      // Left out unless asked, so the address stays as it was for every other search.
      pages: a.pages || undefined,
      tz: Option.getOrUndefined(a.tz) || timeZoneFor(expanded.join(" ")),
    };
    const client = yield* Client;
    if (a.count) {
      const counted = yield* client.count(search);
      yield* out(counted, () => String(counted.count));
    } else {
      const notes = yield* client.list({
        ...search,
        sort: Option.getOrUndefined(a.sort),
        limit: Option.getOrUndefined(a.limit),
      });
      yield* out(notes, () => notes.map(line).join("\n") || "(no notes)");
    }
  }, reported),
).pipe(
  Command.withAlias("list"),
  Command.withDescription("List / search; `@<view>` runs a saved search"),
);

export const totals = Command.make(
  "totals",
  {
    query: words("query"),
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
    tz,
  },
  Effect.fn(function* (a) {
    const q = a.query.join(" ") || undefined;
    const answer = yield* (yield* Client).totals({
      q,
      total: a.total,
      group: Option.getOrUndefined(a.group),
      tz: Option.getOrUndefined(a.tz) || timeZoneFor(q ?? ""),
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
    yield* out(all, () => all.map((t) => `#${t.tag} (${t.count})`).join("\n") || "(no tags)");
  }, reported),
).pipe(Command.withDescription("List tags"));

export const properties = Command.make(
  "properties",
  {},
  Effect.fn(function* () {
    const all = yield* (yield* Client).properties();
    yield* out(
      all,
      () =>
        all
          .map(
            (p) =>
              `${p.name} (${p.types.join("/")}, ${p.notes} notes)${p.values.length ? `: ${p.values.map((v) => v.value).join(", ")}` : ""}`,
          )
          .join("\n") || "(no properties)",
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
    yield* out(all, () => all.map(viewLine).join("\n") || "(no views)");
  }, reported),
).pipe(
  Command.withDescription("List, save, rename or delete saved searches"),
  Command.withSubcommands([
    Command.make(
      "add",
      {
        name: Argument.String("name"),
        query: Argument.String("query").pipe(Argument.atLeast(1)),
        layout,
        options,
      },
      Effect.fn(function* (a) {
        const v = yield* (yield* Client).createView({
          name: a.name,
          query: a.query.join(" "),
          layout: Option.getOrUndefined(a.layout),
          options: yield* readOptions(a.options),
        });
        yield* out(v, () => savedLine(v));
      }, reported),
    ).pipe(Command.withDescription("Save a search")),
    Command.make(
      "set",
      {
        name: Argument.String("name"),
        query: Flag.String("query").pipe(Flag.withDescription("Its new search"), Flag.optional),
        layout: newLayout,
        options,
      },
      Effect.fn(function* (a) {
        const patch = yield* readOptions(a.options);
        if (Option.isNone(a.query) && Option.isNone(a.layout) && !patch)
          yield* usage("Nothing to change: give --query, --layout or --options");
        const view = yield* findView(a.name);
        const chosen = Option.getOrUndefined(a.layout);
        const v = yield* (yield* Client).updateView(view.id, {
          query: Option.getOrUndefined(a.query),
          layout: chosen === "none" ? null : chosen,
          options: patch,
        });
        yield* out(v, () => savedLine(v));
      }, reported),
    ).pipe(
      Command.withDescription(
        "Change a saved search's query, layout or layout options; only what is given changes",
      ),
    ),
    Command.make(
      "copy",
      { name: Argument.String("name"), to: Argument.String("new-name").pipe(Argument.optional) },
      Effect.fn(function* (a) {
        const view = yield* findView(a.name);
        const v = yield* (yield* Client).copyView(view.id, Option.getOrUndefined(a.to));
        yield* out(v, () => savedLine(v));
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
            `moved ${view.name} to Recently deleted for ${TRASH_DAYS} days (pad trash restore "${view.name}" brings it back)`,
        );
      }, reported),
    ).pipe(
      Command.withAlias("delete"),
      Command.withDescription(`Delete a saved search: to Recently deleted for ${TRASH_DAYS} days`),
    ),
    Command.make(
      "rename",
      { name: Argument.String("name"), to: Argument.String("new-name") },
      Effect.fn(function* (a) {
        const view = yield* findView(a.name);
        const renamed = yield* (yield* Client).updateView(view.id, { name: a.to });
        yield* out(renamed, () => `renamed ${view.name} to ${renamed.name}`);
      }, reported),
    ).pipe(Command.withDescription("Rename a saved search; a name another view has is refused")),
  ]),
);
