import { useState } from "react";

import { withNoteInputs } from "@/shared/components";
import { mergeViewOptions, readInputLines } from "@/shared/layouts";
import { optionOf, readNoteSort, sortOfOption, sortText } from "@/shared/sorting";
import type { LayoutOptions } from "@/web/components/notes/layout-settings";
import { useNoteInputs } from "@/web/components/notes/note-inputs";
import { useSearch } from "@/web/hooks/search.hook";
import { useStore } from "@/web/hooks/store.hook";
import { sameQuery, useActiveView, useViewMutations } from "@/web/hooks/views.hook";
import type { NewView, View } from "@/web/lib/api";
import { readInput } from "@/web/lib/computing";
import { Store } from "@/web/lib/store";

// Options set on this page for the main list's search: they show at once, even offline, over the
// view's.
const picked = new Store<{ q: string; values: Record<string, unknown> } | null>(null);

/**
 * The options set for the search in force while it has no view, for a view saved now to keep:
 * otherwise saving it would forget the board's columns or the table's order just chosen.
 */
export function usePickedOptions(): Pick<NewView, "options"> {
  const { q, sort } = useSearch();
  const pick = useStore(picked);
  const set = Object.entries({
    ...(pick && sameQuery(pick.q, q) ? pick.values : {}),
    // The search's own order is in the address, not here; a view saved now keeps it.
    ...(sort && { sort: optionOf(readNoteSort(sort)!) }),
  }).filter(([, value]) => value !== null);
  return set.length ? { options: Object.fromEntries(set) } : {};
}

/**
 * The change that sets option `name` to `next`: only that option is sent, and the server merges
 * it (mergeViewOptions: a whole grouping replaces the old one).
 */
const optionPatch = (name: string, next: unknown) => ({ options: { [name]: next } });

/**
 * The main list's layout options, for the search in force: kept by its view, if it has one. Only
 * the option set is sent, so the view's others, known here or not, stay as they are.
 */
export function useListOptions(): LayoutOptions {
  const { q, sort, setSort } = useSearch();
  const view = useActiveView();
  const { update } = useViewMutations();
  const pick = useStore(picked);
  const mine = pick && sameQuery(pick.q, q) ? pick.values : {};
  // Without a view the order is the search's: kept in the address, so a reload or a link has it.
  const plain = sort ? readNoteSort(sort) : null;
  return {
    get: (name) =>
      name === "sort" && !view
        ? plain && optionOf(plain)
        : name in mine
          ? mine[name]
          : view?.options[name],
    set: (name, next) => {
      if (name === "sort" && !view) {
        const read = sortOfOption(next);
        setSort(read ? sortText(read) : null);
        return;
      }
      // From the store, not this render: one submit sets several options (groupBy, groups, rowsBy).
      const latest = picked.get();
      const values = latest && sameQuery(latest.q, q) ? latest.values : {};
      picked.set({ q, values: { ...values, [name]: next } });
      if (view) update(view, optionPatch(name, next));
    },
  };
}

/**
 * Options from `base`, changed on this page only and never sent: what a shared note's views show,
 * and what an embed shows over its view's. What is set here wins while the page is open; the rest
 * follows `base` as it changes.
 */
export function usePageOptions(base: Record<string, unknown>): LayoutOptions {
  const [mine, setMine] = useState<Record<string, unknown>>({});
  return {
    get: (name) => (name in mine ? mine[name] : base[name]),
    set: (name, next) => setMine((m) => ({ ...m, [name]: next })),
  };
}

/**
 * An embedded view's options: what its block sets (`own`, shared/embeds.ts embedOptions) over what
 * the view it names keeps. A change is kept by that view, as the main list's view keeps it, unless
 * the block sets that option, which the view couldn't change; a search's own (`query:`) are this
 * page's alone, apart from the main list's.
 */
export function useEmbedOptions(
  view: View | undefined,
  own: Record<string, unknown>,
): LayoutOptions {
  const { update } = useViewMutations();
  const page = usePageOptions(mergeViewOptions(view?.options ?? {}, own));
  return {
    get: page.get,
    set: (name, next) => {
      page.set(name, next);
      if (view && !(name in own)) update(view, optionPatch(name, next));
    },
  };
}

/**
 * `options` as a view embedded in a note reads them: its inputs and the note's own `pad-input`
 * values together. A value edited here goes where it is written: a `pad-input` block's, or an
 * input line of the block itself, by rewriting the note (`useNoteInputs`); the saved view's own
 * stay the view's.
 */
export function useNoteReadingOptions(
  embed: { inputs?: string[] | undefined },
  options: LayoutOptions,
): LayoutOptions {
  const note = useNoteInputs();
  if (!note.inputs.length && !embed.inputs?.length) return options;
  const fromNote = new Set(note.inputs.map((i) => i.name));
  const inBlock = new Set(inputNames(embed.inputs ?? []));
  const merged = () => withNoteInputs(readInputLines(options.get("inputs")), note.inputs);
  return {
    get: (name) => (name === "inputs" && note.inputs.length ? merged() : options.get(name)),
    set: (name, next) => {
      if (name !== "inputs") {
        options.set(name, next);
        return;
      }
      const before = merged();
      const lines = readInputLines(next);
      const changed = lines.filter((line, i) => line !== before[i]);
      const names = changed.map((line) => readInput(line)?.name ?? "");
      const written = names.every((n) => fromNote.has(n) || inBlock.has(n));
      if (note.set && lines.length === before.length && changed.length && written) {
        changed.forEach((line, i) => note.set?.(names[i]!, readInput(line)?.value ?? ""));
        return;
      }
      // The saved view's own lines: those of the note stay out of it.
      options.set(
        "inputs",
        lines.filter(
          (line) =>
            !fromNote.has(readInput(line)?.name ?? "") || inBlock.has(readInput(line)?.name ?? ""),
        ),
      );
    },
  };
}

const inputNames = (lines: readonly string[]) =>
  lines.flatMap((line) => readInput(line)?.name ?? []);
