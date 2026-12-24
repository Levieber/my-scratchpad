// How notes are ordered by a sort: a column of the table (title, tags, author, progress, updated)
// or a property (`due`, `abs(amount)`). One module for the server, which orders every match, and
// the PWA, which shows the order and names it in a view's `options.sort`.

import { type PropertySort, readSort, sortNotes } from "@/modules/properties/domain/properties";

import { isObject, isTableColumn, type TableColumn } from "./layouts";

/** A note as far as a column sort reads it. */
export type Sortable = {
  title: string;
  tags: readonly string[];
  author: string;
  updated_at: string;
  progress: { done: number; total: number };
};

/** The column a sort names; the five column names are reserved, so `updated` is never a property. */
export const columnOf = ({ by, abs }: PropertySort): TableColumn | null =>
  !abs && isTableColumn(by) ? by : null;

/**
 * What the table sorts a note by in `column`. Progress is the share done, and a note without
 * tasks sorts below one with none done.
 */
export function tableValue(n: Sortable, column: TableColumn): string | number {
  switch (column) {
    case "title":
      return n.title.toLowerCase();
    case "tags":
      return n.tags.join(" ");
    case "progress":
      return n.progress.total ? n.progress.done / n.progress.total : -1;
    case "updated":
      return n.updated_at;
    case "author":
      return n.author;
    default:
      return column satisfies never;
  }
}

const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

/** `notes` in the order of `sort`; equal ones keep the order given, notes without a property last. */
export function orderNotes<N extends Sortable>(notes: readonly N[], sort: PropertySort): N[] {
  const column = columnOf(sort);
  if (!column) return sortNotes(notes, sort);
  const turn = sort.desc ? -1 : 1;
  return notes.toSorted((a, b) => turn * compare(tableValue(a, column), tableValue(b, column)));
}

/** What a sort text asks (`due`, `-updated`, `abs(amount)`), or null when it names nothing. */
export const readNoteSort = readSort;

/** A view's stored `options.sort` as a sort, or null when it holds none this app can read. */
export function sortOfOption(stored: unknown): PropertySort | null {
  if (!isObject(stored) || typeof stored["by"] !== "string") return null;
  const read = readSort(stored["by"]);
  return read && { ...read, desc: stored["desc"] === true };
}

/** The `by` a sort is stored under: the column or property, `abs(…)` around a magnitude. */
export const optionOf = ({ by, desc, abs }: PropertySort) => ({
  by: abs ? `abs(${by})` : by,
  desc,
});

/** The text form (`-abs(amount)`, `updated`): what `sort=` and `--sort` take. */
export const sortText = ({ by, desc, abs }: PropertySort) =>
  `${desc ? "-" : ""}${abs ? `abs(${by})` : by}`;
