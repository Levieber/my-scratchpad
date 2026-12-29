// Share links as the API answers them: where each is read, the notes a note's embedded views show
// and its links name (to share with it, or to link to from its page), and the note as a visitor
// sees it.
import type { BlockNode } from "@tanstack/markdown";
import { parseMarkdown } from "@tanstack/markdown/parser";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

import { readListQuery } from "@/app/server/http";
import type { Store, UserStoreShape } from "@/app/storage/store";
import {
  type PadChartData,
  type PadHistoryData,
  type ShowingComponent,
  type PadStatData,
  type ParsedComponent,
  parseComponentBlock,
  inputLine,
  inputsIn,
  progressLines,
  type PadInputData,
  viewsIn,
} from "@/modules/blocks/domain/components";
import { type Embed, embedOptions } from "@/modules/blocks/domain/embeds";
import {
  type SharedPlaceholder,
  placeholderText,
} from "@/modules/blocks/domain/shared-placeholders";
import { filesIn } from "@/modules/files/domain/files";
import { inputParams, type TotalsAnswer } from "@/modules/formulas/domain/formula";
import { sameTitle, targetsIn, withoutIds } from "@/modules/notes/domain/links";
import { spaceDescription } from "@/modules/notes/domain/spaces";
import { asPageReads } from "@/modules/notes/domain/task-text";
import { parseWhen, propertyOf, propertyHeading } from "@/modules/properties/domain/properties";
import { HISTORY_LIMITS } from "@/modules/properties/domain/property-history";
import { propertyHistory } from "@/modules/properties/server/property-history";
import { addressOf, type ShareRow } from "@/modules/sharing/storage/shares";
import {
  DEFAULT_GROUP_BY,
  isObject,
  mergeViewOptions,
  readHighlightRules,
  readPropertyNames,
  highlightFormulaLines,
  readFormulaLines,
  readTotalLines,
  shownLayout,
} from "@/modules/views/domain/layouts";
import { sortOfOption, sortText } from "@/modules/views/domain/sorting";
import {
  listComputed,
  type NoteWithComputed,
  readComputing,
} from "@/modules/views/server/computed";
import { resolveNote } from "@/modules/views/server/history-lookups";
import { totalsFor } from "@/modules/views/server/totals";
import {
  LAYOUT_OPTIONS,
  type Note,
  type Share,
  type SharedNote,
  type SharePreview,
  type View,
} from "@/shared/domain/domain";
import { sharePath } from "@/shared/domain/pages";
import { dayIn } from "@/shared/domain/time-zone";
import { FileNotFound } from "@/shared/storage/errors";

import { hidesText, withoutComponents, withPlaceholders } from "./shared-body";

type Shares = UserStoreShape;

/**
 * Told where each block of the note is and why one shows nothing, by its data. Nobody listens for a
 * visitor, who isn't told what the owner's searches and formulas got wrong.
 */
export const Trial = Context.Reference<{
  placed: (block: object, place: { component: ShowingComponent["type"]; line: number }) => void;
  refused: (block: object, reason: string) => void;
}>("pad/shares/Trial", {
  defaultValue: () => ({ placed: () => undefined, refused: () => undefined }),
});

const refused = (block: object, reason: string) =>
  Effect.map(Trial, (trial) => trial.refused(block, reason));

/** What a block shows when its search or formula is refused. */
const orShow =
  <B>(block: object, fallback: () => B) =>
  <A, E extends { message: string }, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.catch(effect, (error) => Effect.as(refused(block, error.message), fallback()));

/** A link keeps the form it was handed out in, so what is shown is what people hold. */
const pathTo = ({ token, options }: Pick<ShareRow, "token" | "options">) =>
  sharePath(token, { inPath: addressOf(options) !== "private" });

/** A stored share with its note's address: on `origin`, the server's public one or the request's. */
export const shareOf = ({ options, ...row }: ShareRow, origin: string): Share => {
  const path = pathTo({ token: row.token, options });
  return { ...row, path, url: origin + path, address: addressOf(options) };
};

/**
 * The registered component blocks of a body this server can parse, as the PWA finds them
 * (blocks/ui/helpers/note-markdown.ts): wherever a block can hold another, but not inside code.
 */
export function componentsIn(body: string): ParsedComponent[] {
  const found: ParsedComponent[] = [];
  const walk = (blocks: BlockNode[]) => {
    for (const block of blocks) {
      if (block.type === "code") {
        const parsed = parseComponentBlock(block.lang, block.meta, block.value);
        if (parsed.status === "ok") found.push(parsed.component);
      } else if (block.type === "list") for (const item of block.items) walk(item.children);
      else if (
        block.type === "blockquote" ||
        block.type === "callout" ||
        block.type === "component"
      )
        walk(block.children);
    }
  };
  const { text, shown } = asPageReads(body);
  walk(shown(parseMarkdown(text).children));
  return found;
}

// Every option a layout declares: what a shared embed passes on of its view's options, so what
// else a view keeps (a newer app's) stays the owner's.
const OPTION_NAMES = new Set(Object.values(LAYOUT_OPTIONS).flatMap((o) => Object.keys(o)));

const layoutOptions = (view: View | undefined) =>
  Object.fromEntries(Object.entries(view?.options ?? {}).filter(([k]) => OPTION_NAMES.has(k)));

/**
 * The notes each of the note's `pad-view` components (top-level or inside `pad-row`) shows now,
 * by its key, and how it shows them. With `onlyShared`, only notes that are shared themselves are
 * matched; the host note itself is always left out.
 */
const embedded = (
  store: Shares,
  note: Note,
  embeds: readonly Embed[],
  timeZone: string,
  onlyShared: boolean,
  noteInputs: readonly PadInputData[],
) =>
  Effect.gen(function* () {
    if (!embeds.length) return [];
    const views = embeds.some((e) => e.view) ? yield* store.views : [];
    return yield* Effect.forEach(embeds, (embed) =>
      Effect.gen(function* () {
        const view = embed.view ? views.find((v) => sameTitle(v.name, embed.view!)) : undefined;
        const query = embed.query ?? view?.query;
        const options = mergeViewOptions(layoutOptions(view), embedOptions(embed));
        const shown = { layout: embed.layout ?? view?.layout ?? null, options };
        if (query === undefined) {
          yield* refused(embed, `No saved view is named "${embed.view}".`);
          return { ...shown, totals: null as TotalsAnswer | null, notes: [] as NoteWithComputed[] };
        }
        const zone = embed.tz ?? timeZone;
        // One more than it shows: the host, which a view of its own page matches, is left out after.
        const search = new URLSearchParams({
          q: query,
          limit: String(embed.limit + 1),
          tz: zone,
        });
        // Its order is the block's, else its view's, taken over every shared note it finds.
        const sort = sortOfOption(options["sort"]);
        if (sort) search.set("sort", sortText(sort));
        // A search the server can't read shows nothing here, as a failed embed does in the app.
        const formulas = formulaLinesOf(options);
        const computing = formulas.length
          ? yield* readComputing(withComputing(search, options, noteInputs, note.id)).pipe(
              orShow(embed, () => null),
            )
          : null;
        const listed: NoteWithComputed[] = yield* Effect.flatMap(readListQuery(search), (q) => {
          const scoped = onlyShared ? { ...q, shared: true } : q;
          return computing
            ? listComputed(store, search, scoped, computing, onlyShared)
            : store.list(scoped);
        }).pipe(orShow(embed, () => []));
        const totals = onlyShared
          ? yield* sharedTotals(store, note, query, zone, embed, view, noteInputs)
          : null;
        return {
          ...shown,
          totals,
          notes: listed.filter((n) => n.id !== note.id).slice(0, embed.limit),
        };
      }),
    );
  });

// The grouping a block's totals follow: its own, else its view's, as the app merges them.
const totalsGroup = (options: Record<string, unknown>) => {
  const by = isObject(options["groupBy"]) ? options["groupBy"] : {};
  if (by["by"] === "prefix" && typeof by["prefix"] === "string") return by["prefix"];
  if (by["by"] === "month" && typeof by["property"] === "string") return `month:${by["property"]}`;
  return undefined;
};

// A view's formulas, and the hidden ones that decide its formula highlight rules.
const formulaLinesOf = (options: Record<string, unknown>) => [
  ...readFormulaLines(options["formulas"]),
  ...highlightFormulaLines(readHighlightRules(options["highlight"])),
];

// The block's formulas and its note's `pad-input` values as the API takes them, so a visitor's
// figures are the owner's.
const withComputing = (
  search: URLSearchParams,
  options: Record<string, unknown>,
  inputs: readonly PadInputData[],
  /** The shared note holding the block, which `history("this", …)` names. */
  host: string,
) => {
  search.set("this", host);
  for (const line of formulaLinesOf(options)) search.append("formula", line);
  for (const input of inputParams(inputs.map(inputLine))) search.append("input", input);
  return search;
};

/**
 * The totals a block shows over the shared notes its search finds: the block's own, else its
 * view's, with the grouping of the block or the view. Never more than shared notes reach a figure.
 */
const sharedTotals = (
  store: Shares,
  host: Note,
  query: string,
  zone: string,
  embed: Embed,
  view: View | undefined,
  noteInputs: readonly PadInputData[],
) => {
  const options = mergeViewOptions(layoutOptions(view), embedOptions(embed));
  const lines = readTotalLines(options["totals"]);
  if (lines.length === 0) return Effect.succeed(null);
  const search = withComputing(
    new URLSearchParams({ q: query, tz: zone }),
    options,
    noteInputs,
    host.id,
  );
  for (const line of lines) search.append("total", line);
  const sort = sortOfOption(options["sort"]);
  if (sort) search.set("sort", sortText(sort));
  const group = totalsGroup(options);
  if (group) search.set("group", group);
  return totalsFor(store, search, true).pipe(orShow(embed, () => null));
};

/** The lines of a card of a shared note over the shared notes its search finds, grouped if it says. */
const sharedCardTotals = (
  store: Shares,
  host: Note,
  card: { query: string; tz?: string },
  lines: readonly string[],
  group: string | undefined,
  timeZone: string,
  noteInputs: readonly PadInputData[],
) => {
  const search = withComputing(
    new URLSearchParams({ q: card.query, tz: card.tz ?? timeZone }),
    {},
    noteInputs,
    host.id,
  );
  for (const line of lines) search.append("total", line);
  if (group) search.set("group", group);
  return totalsFor(store, search, true).pipe(orShow(card, () => null));
};

/**
 * The rows of a `pad-history` of a shared note: only when the note it names is shared itself, with
 * no author or revision. A delta counts from the change before, so it is sent only with that one.
 */
const sharedHistory = (
  store: Shares,
  host: Note,
  data: PadHistoryData,
  timeZone: string,
  block: object = data,
) =>
  Effect.gen(function* () {
    const target = yield* resolveNote(store, data.from, { host: host.id, onlyShared: true });
    if (!target || "error" in target) {
      yield* refused(block, `No note is named "${data.from}".`);
      return null;
    }
    const { id } = target;
    const zone = data.tz ?? timeZone;
    const today = dayIn(zone, yield* Clock.currentTimeMillis);
    const { changes, rows } = yield* propertyHistory(
      store,
      id,
      data.property,
      { ...data, timeZone: zone },
      today,
    );
    const sent = new Set(rows.map((r) => r.revision));
    const before = new Map(changes.slice(1).map((c, i) => [c.revision, changes[i]!.revision]));
    return rows.map(({ revision, value, delta, date }) => ({
      value,
      delta: sent.has(before.get(revision)!) ? delta : null,
      date,
    }));
  });

/** A `pad-chart` of a shared note: its groups over shared notes, or a shared note's values. */
const sharedChart = (
  store: Shares,
  host: Note,
  data: PadChartData,
  timeZone: string,
  noteInputs: readonly PadInputData[],
) =>
  Effect.gen(function* () {
    const { kind } = data;
    if (data.source === "totals") {
      const answer = yield* sharedCardTotals(
        store,
        host,
        data,
        [data.total],
        data.group,
        timeZone,
        noteInputs,
      );
      return {
        kind,
        label: data.label ?? (answer?.totals[0]?.name || null),
        // The groups are all it draws.
        answer: answer && {
          ...(answer.by && { by: answer.by }),
          totals: [],
          groups: answer.groups,
        },
      };
    }
    const history: PadHistoryData = { ...data, order: "desc", limit: HISTORY_LIMITS.most };
    const rows = yield* sharedHistory(store, host, history, timeZone, data);
    return {
      kind,
      label: data.label ?? (rows ? propertyHeading(data.property) : null),
      rows: rows && rows.map(({ value, date }) => ({ value, date })),
    };
  });

/** How many shared notes match a `pad-stat` of a shared note. */
const sharedStat = (store: Shares, stat: PadStatData, timeZone: string) =>
  Effect.flatMap(readListQuery(new URLSearchParams({ q: stat.query, tz: timeZone })), (q) =>
    store.count({ ...q, shared: true }),
  ).pipe(orShow(stat, () => 0));

/**
 * Which tags of a note an embedded view displays, so a visitor gets those and no other: the
 * ones its grouping reads (a board's columns, a month's date), the properties it shows, sorts by
 * or highlights, and nothing the view doesn't ask for (the plain tags of a card, a table's tags
 * column). A grouping counts for a board or sections, and for a highlight rule, which skips a
 * note that is done.
 */
export function shownTags(layout: string | null, options: Record<string, unknown>) {
  const names = new Set(readPropertyNames(options["properties"]));
  const sort = sortOfOption(options["sort"]);
  if (sort) names.add(sort.by);
  const rules = readHighlightRules(options["highlight"]);
  for (const rule of rules) {
    const condition = parseWhen(rule.when);
    if (condition) names.add(condition.name);
  }
  const grouped = ["board", "sections"].includes(shownLayout(layout).layout) || rules.length > 0;
  const group: Record<string, unknown> = isObject(options["groupBy"])
    ? options["groupBy"]
    : DEFAULT_GROUP_BY;
  const groupTags = new Set(Array.isArray(group["tags"]) ? group["tags"] : []);
  const groupHas = (tag: string) => {
    if (!grouped) return false;
    if (group["by"] === "prefix")
      return typeof group["prefix"] === "string" && tag.startsWith(group["prefix"]);
    if (group["by"] === "tags") return groupTags.has(tag);
    return group["by"] === "month" && propertyOf(tag)?.name === group["property"];
  };
  return (tag: string) => groupHas(tag) || names.has(propertyOf(tag)?.name ?? "");
}

const distinct = (lists: { notes: NoteWithComputed[] }[]) => [
  ...new Map(lists.flatMap((l) => l.notes).map((n) => [n.id, n])).values(),
];

/** The notes its embedded views show now, one each: to the owner, or to a visitor. */
export const embeddedNotes = (store: Shares, id: string, timeZone: string, onlyShared = false) =>
  Effect.map(
    Effect.flatMap(store.get(id), (note) =>
      embedded(
        store,
        note,
        viewsIn(componentsIn(note.body)),
        timeZone,
        onlyShared,
        inputsIn(componentsIn(note.body)),
      ),
    ),
    distinct,
  );

/** The notes a note links to that exist, one each, the note itself left out. */
export const linkedNotes = (store: Shares, id: string) =>
  Effect.gen(function* () {
    const note = yield* store.get(id);
    const resolved = yield* store.resolveLinks(targetsIn(note.body));
    const ids = [...new Set(resolved.values())].filter((n) => n !== id);
    return yield* Effect.forEach(ids, store.get);
  });

/** What an answer says of notes that are shared, or could be. */
export const candidates = (store: Shares, notes: readonly Note[]) =>
  Effect.map(store.linksOf(notes), (links) =>
    notes.map((n) => ({ id: n.id, title: n.title, shared: links.has(n.id) })),
  );

/**
 * The note, `others` and what a visitor finds in its views, which can be notes that the owner's
 * views have no room for: those that a visitor gets no text of.
 */
export const textHidden = (store: Shares, id: string, others: readonly Note[], timeZone: string) =>
  Effect.gen(function* () {
    const found = yield* embeddedNotes(store, id, timeZone, true);
    const notes = new Map([yield* store.get(id), ...others, ...found].map((n) => [n.id, n]));
    // Each is read as a visitor's page is, so others are answered in between.
    return yield* Effect.filter([...notes.values()], (note) =>
      Effect.as(Effect.yieldNow, hidesText(note.body)),
    );
  });

/** `GET /api/notes/:id/share`: its link, if any, and what sharing its embeds and links would add. */
export const sharePreview = (store: Shares, id: string, origin: string, timeZone: string) =>
  Effect.gen(function* () {
    const share = yield* store.shareOf(id);
    const shown = yield* embeddedNotes(store, id, timeZone);
    const linked = yield* linkedNotes(store, id);
    return {
      share: share._tag === "Some" ? shareOf(share.value, origin) : null,
      embedded: yield* candidates(store, shown),
      linked: yield* candidates(store, linked),
      text_hidden: yield* candidates(
        store,
        yield* textHidden(store, id, [...shown, ...linked], timeZone),
      ),
    } satisfies SharePreview;
  });

/**
 * `GET /api/shared/note`: the note, with each component block of its body replaced by a
 * placeholder; the notes each embedded view shows that are shared too, shared-only counts and
 * totals, and the links that name a shared note. The rest stay out: a visitor learns nothing of a
 * note nobody shared, not even that it is there.
 */
export const sharedNote = (store: Store["Service"], token: string, timeZone: string) =>
  Effect.flatMap(store.sharedNote(token), ({ note, ownerId }) =>
    sharedIn(store.forUser(ownerId), note, timeZone),
  );

/** The files a visitor is shown: those `body`, the text they are served, mentions. */
const filesShown = (store: Shares, body: string) => {
  const mentioned = new Set(filesIn(body));
  if (!mentioned.size) return Effect.succeed([]);
  return Effect.map(store.files, (files) =>
    files.flatMap(({ id, name, type, bytes }) =>
      mentioned.has(id) ? [{ id, name, type, bytes }] : [],
    ),
  );
};

/** A file of the note `token` shares, and whose it is; any other is one that doesn't exist. */
export const sharedFile = (store: Store["Service"], token: string, id: string) =>
  Effect.gen(function* () {
    const { note, ownerId } = yield* store.sharedNote(token);
    // With the placeholders the page is given: without them, the text around can be read another way.
    const shown = filesIn(withPlaceholders(note.body, () => "").body).includes(id);
    if (!shown) return yield* new FileNotFound({ id });
    return { file: yield* store.forUser(ownerId).file(id), ownerId };
  });

/**
 * What a chat app is told of a shared note: its title and first line, both of which a visitor reads
 * on its page. Null unless its owner chose a standard address, whichever form was asked for.
 */
export const linkPreview = (store: Store["Service"], token: string) =>
  store.sharedNote(token).pipe(
    Effect.map(({ note, address }) =>
      address === "standard"
        ? {
            title: note.title,
            description: spaceDescription(withoutComponents(note.body), note.title),
          }
        : null,
    ),
    Effect.catchTag("ShareNotFound", () => Effect.succeed(null)),
  );

const sharedIn = (store: Shares, note: Note, timeZone: string) =>
  Effect.gen(function* () {
    // Each leaf component gets a ref in document order; a row is a placeholder of its items' refs.
    const leaves: { ref: number; component: ShowingComponent }[] = [];
    const trial = yield* Trial;
    const leaf = (component: ShowingComponent, line: number): number => {
      trial.placed(component.data, { component: component.type, line });
      leaves.push({ ref: leaves.length, component });
      return leaves.length - 1;
    };
    const stripped = withPlaceholders(note.body, (component, line) => {
      const kinds = {
        "pad-view": "view",
        "pad-stat": "stat",
        "pad-total": "total",
        "pad-progress": "progress",
        "pad-history": "history",
        "pad-chart": "chart",
      } as const;
      let placeholder: SharedPlaceholder = { kind: "hidden" };
      if (component?.type === "pad-row")
        placeholder = {
          kind: "row",
          // An input holds a value for the note's views; a visitor is shown what it computes.
          refs: component.data.items.flatMap((i) =>
            i.type === "pad-input" ? [] : [leaf(i, line)],
          ),
        };
      else if (component && component.type !== "pad-form" && component.type !== "pad-input")
        placeholder = { kind: kinds[component.type], ref: leaf(component, line) };
      return placeholderText(placeholder);
    });
    const views = leaves.flatMap((l) =>
      l.component.type === "pad-view" ? [{ ...l, data: l.component.data }] : [],
    );
    const noteInputs = inputsIn(componentsIn(note.body));
    const lists = yield* embedded(
      store,
      note,
      views.map((v) => v.data),
      timeZone,
      true,
      noteInputs,
    );
    const stats = yield* Effect.forEach(
      leaves.flatMap((l) =>
        l.component.type === "pad-stat" ? [{ ref: l.ref, data: l.component.data }] : [],
      ),
      ({ ref, data }) =>
        Effect.map(sharedStat(store, data, timeZone), (count) => ({
          ref,
          label: data.label,
          count,
        })),
    );
    const totals = yield* Effect.forEach(
      leaves.flatMap((l) =>
        l.component.type === "pad-total" ? [{ ref: l.ref, data: l.component.data }] : [],
      ),
      ({ ref, data }) =>
        Effect.map(
          sharedCardTotals(store, note, data, [data.total], data.group, timeZone, noteInputs),
          (answer) => ({
            ref,
            label: data.label ?? null,
            answer,
          }),
        ),
    );
    const goals = yield* Effect.forEach(
      leaves.flatMap((l) =>
        l.component.type === "pad-progress" ? [{ ref: l.ref, data: l.component.data }] : [],
      ),
      ({ ref, data }) =>
        Effect.map(
          sharedCardTotals(store, note, data, progressLines(data), undefined, timeZone, noteInputs),
          (answer) => ({
            ref,
            label: data.label,
            ...(data.unit && { unit: data.unit }),
            answer,
          }),
        ),
    );
    const histories = yield* Effect.forEach(
      leaves.flatMap((l) =>
        l.component.type === "pad-history" ? [{ ref: l.ref, data: l.component.data }] : [],
      ),
      ({ ref, data }) =>
        Effect.map(sharedHistory(store, note, data, timeZone), (rows) => ({
          ref,
          // Its property's name goes out only with values to head.
          label: data.label ?? (rows ? propertyHeading(data.property) : null),
          rows,
        })),
    );
    const charts = yield* Effect.forEach(
      leaves.flatMap((l) =>
        l.component.type === "pad-chart" ? [{ ref: l.ref, data: l.component.data }] : [],
      ),
      ({ ref, data }) =>
        Effect.map(sharedChart(store, note, data, timeZone, noteInputs), (chart) => ({
          ref,
          ...chart,
        })),
    );
    // The links of the note and of the notes an embedded view shows, read for the ids they name.
    const own = targetsIn(note.body);
    const resolvedAll = yield* store.resolveLinks([
      ...new Set([
        ...own,
        ...lists.flatMap(({ notes }) => notes.flatMap((n) => targetsIn(n.body))),
      ]),
    ]);
    const resolved = new Map(
      own.flatMap((t) => (resolvedAll.has(t) ? [[t, resolvedAll.get(t)!]] : [])),
    );
    const shared = yield* store.linksOf([
      ...distinct(lists),
      ...[...resolvedAll.values()].map((id) => ({ id })),
    ]);
    const pathOf = (id: string) => {
      const link = shared.get(id);
      return link && pathTo(link);
    };
    const hideUnshared = (body: string) =>
      withoutIds(body, (id) => resolvedAll.get(id) === id && !pathOf(id));
    return {
      title: note.title,
      // A link by id to a note that isn't shared reads as its label alone, not a link: its id stays out too.
      body: hideUnshared(stripped.body),
      updated_at: note.updated_at,
      embeds: lists.map(({ notes, options, layout, totals: shownTotals }, i) => {
        const keep = shownTags(layout, options);
        // The formulas of its totals are the owner's; the answer is what a visitor is shown.
        const { totals: _formulas, formulas: _computing, ...visible } = options;
        return {
          ref: views[i]!.ref,
          layout,
          options: visible,
          totals: shownTotals,
          notes: notes.flatMap((n) => {
            const path = pathOf(n.id);
            if (!path) return [];
            const { title, body, progress, updated_at } = n;
            return [
              {
                path,
                title,
                body: hideUnshared(withoutComponents(body)),
                tags: n.tags.filter(keep),
                ...(n.computed && { computed: n.computed }),
                progress,
                updated_at,
              },
            ];
          }),
        };
      }),
      stats,
      totals,
      progress: goals,
      histories,
      charts,
      files: yield* filesShown(store, stripped.body),
      links: [...resolved].flatMap(([target, id]) => {
        const path = pathOf(id);
        return path ? [{ target, path }] : [];
      }),
    } satisfies SharedNote;
  });
