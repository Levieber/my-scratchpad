// Share links as the API answers them: where each is read, the notes a note's embedded views show
// and its links name (to share with it, or to link to from its page), and the note as a visitor
// sees it.
import type { BlockNode } from "@tanstack/markdown";
import { parseMarkdown } from "@tanstack/markdown/parser";
import * as Effect from "effect/Effect";

import type { ShareRow } from "@/server/storage/shares";
import type { Store } from "@/server/storage/store";
import {
  LAYOUT_OPTIONS,
  type Note,
  type Share,
  type SharedNote,
  type SharePreview,
  type View,
} from "@/shared/domain";
import { type Embed, EMBED_LANG, embedKey, readEmbed } from "@/shared/embeds";
import { sameTitle, targetsIn, withoutIds } from "@/shared/links";
import { sharePath } from "@/shared/pages";

import { readListQuery } from "./http";

type Shares = Store["Service"];

/** A stored share with its address: on `origin`, the server's public one or the request's. */
export const shareOf = (row: ShareRow, origin: string): Share => {
  const path = sharePath(row.token);
  return { ...row, path, url: origin + path };
};

/**
 * The `pad-view` blocks of a body this server can read, as the PWA finds them
 * (web/lib/note-markdown.ts): wherever a block can hold another, but not inside code.
 */
export function embedsIn(body: string): Embed[] {
  const found: Embed[] = [];
  const walk = (blocks: BlockNode[]) => {
    for (const block of blocks) {
      if (block.type === "code" && block.lang === EMBED_LANG) {
        const embed = readEmbed(block.value, block.meta);
        if (embed) found.push(embed);
      } else if (block.type === "list") for (const item of block.items) walk(item.children);
      else if (
        block.type === "blockquote" ||
        block.type === "callout" ||
        block.type === "component"
      )
        walk(block.children);
    }
  };
  walk(parseMarkdown(body).children);
  return found;
}

// Every option a layout declares: what a shared embed passes on of its view's options, so what
// else a view keeps (a newer app's) stays the owner's.
const OPTION_NAMES = new Set(Object.values(LAYOUT_OPTIONS).flatMap((o) => Object.keys(o)));

const layoutOptions = (view: View | undefined) =>
  Object.fromEntries(Object.entries(view?.options ?? {}).filter(([k]) => OPTION_NAMES.has(k)));

/**
 * The notes each of the note's embedded views shows now, by its key, and how it shows them: the
 * search the PWA runs for it (web/components/notes/embedded-view.tsx), a saved view's by name,
 * with the block's layout or the view's. The note itself is left out, as is a view that no longer
 * exists.
 */
const embedded = (store: Shares, note: Note, timeZone: string) =>
  Effect.gen(function* () {
    const embeds = embedsIn(note.body);
    if (!embeds.length) return [];
    const views = embeds.some((e) => e.view) ? yield* store.views : [];
    return yield* Effect.forEach(embeds, (embed) =>
      Effect.gen(function* () {
        const view = embed.view ? views.find((v) => sameTitle(v.name, embed.view!)) : undefined;
        const query = embed.query ?? view?.query;
        const shown = {
          key: embedKey(embed),
          layout: embed.layout ?? view?.layout ?? null,
          options: layoutOptions(view),
        };
        if (query === undefined) return { ...shown, notes: [] as Note[] };
        const search = new URLSearchParams({ q: query, limit: String(embed.limit), tz: timeZone });
        // A search the server can't read shows nothing here, as a failed embed does in the app.
        const listed = yield* Effect.orElseSucceed(
          Effect.flatMap(readListQuery(search), store.list),
          () => [] as Note[],
        );
        return { ...shown, notes: listed.filter((n) => n.id !== note.id) };
      }),
    );
  });

const distinct = (lists: { notes: Note[] }[]) => [
  ...new Map(lists.flatMap((l) => l.notes).map((n) => [n.id, n])).values(),
];

/** The notes its embedded views show now, one each, to share along with it. */
export const embeddedNotes = (store: Shares, id: string, timeZone: string) =>
  Effect.map(
    Effect.flatMap(store.get(id), (note) => embedded(store, note, timeZone)),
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

const candidates = (store: Shares, notes: readonly Note[]) =>
  Effect.map(store.tokensOf(notes), (tokens) =>
    notes.map((n) => ({ id: n.id, title: n.title, shared: tokens.has(n.id) })),
  );

/** `GET /api/notes/:id/share`: its link, if any, and what sharing its embeds and links would add. */
export const sharePreview = (store: Shares, id: string, origin: string, timeZone: string) =>
  Effect.gen(function* () {
    const share = yield* store.shareOf(id);
    return {
      share: share._tag === "Some" ? shareOf(share.value, origin) : null,
      embedded: yield* candidates(store, yield* embeddedNotes(store, id, timeZone)),
      linked: yield* candidates(store, yield* linkedNotes(store, id)),
    } satisfies SharePreview;
  });

/**
 * `GET /api/shared/:token`: the note, the notes each embedded view shows that are shared too, and
 * the links that name a shared note. The rest stay out: a visitor learns nothing of a note nobody
 * shared, not even that it is there.
 */
export const sharedNote = (store: Shares, token: string, timeZone: string) =>
  Effect.gen(function* () {
    const note = yield* store.sharedNote(token);
    const lists = yield* embedded(store, note, timeZone);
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
    const tokens = yield* store.tokensOf([
      ...distinct(lists),
      ...[...resolvedAll.values()].map((id) => ({ id })),
    ]);
    const pathOf = (id: string) => {
      const t = tokens.get(id);
      return t ? sharePath(t) : undefined;
    };
    const hideUnshared = (body: string) =>
      withoutIds(body, (id) => resolvedAll.get(id) === id && !pathOf(id));
    return {
      title: note.title,
      // A link by id to a note that isn't shared reads as its label alone, not a link: its id stays out too.
      body: hideUnshared(note.body),
      updated_at: note.updated_at,
      embeds: lists.map(({ notes, ...shown }) => ({
        ...shown,
        notes: notes.flatMap((n) => {
          const path = pathOf(n.id);
          if (!path) return [];
          const { title, body, tags, progress, updated_at } = n;
          return [{ path, title, body: hideUnshared(body), tags, progress, updated_at }];
        }),
      })),
      links: [...resolved].flatMap(([target, id]) => {
        const path = pathOf(id);
        return path ? [{ target, path }] : [];
      }),
    } satisfies SharedNote;
  });
