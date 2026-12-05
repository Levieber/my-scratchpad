import { createContext, useContext } from "react";

import type { TableColumn } from "@/shared/layouts";
import type { Note } from "@/web/lib/api";

/**
 * A layout's options (shared/domain.ts LAYOUT_OPTIONS) where it is shown: what is stored for it,
 * and setting one. `whole` replaces the option rather than merging into it, for one whose shapes
 * differ.
 */
export type LayoutOptions = {
  get: (name: string) => unknown;
  set: (name: string, next: unknown, whole: boolean) => void;
};

/**
 * What differs between the places a layout is shown (the main list, a view embedded in a note, a
 * shared note's page). A layout reads these, never where it is: a feature added to it shows up in
 * every place, and what a place may not do is said here.
 */
export type LayoutSettings = (
  | /** Your own notes: each opens in the editor; its menu, a board's drag and Move to…, and the layout's pickers change them. */ {
      editable: true;
    }
  | /** A shared note's page: read-only, each note a link to its own page. */ {
      editable: false;
      link: (note: Note) => string;
    }
) & {
  /** Pinned first, then by when they changed (the main list), rather than one plain list. */
  sections: boolean;
  /** The list is the whole screen: previews get a line more. */
  roomy: boolean;
  /** Inside a note: narrower grid cards. */
  compact: boolean;
  /** The table's columns, in order. */
  columns: readonly TableColumn[];
  options: LayoutOptions;
};

const Settings = createContext<LayoutSettings | null>(null);

export const LayoutSettingsProvider = Settings.Provider;

export function useLayoutSettings() {
  const settings = useContext(Settings);
  if (!settings) throw new Error("A layout is shown through NoteLayout, which gives its settings");
  return settings;
}

/**
 * One of the layout's options, and setting it. `read` turns what is stored (by any version of the
 * app) into what this one shows.
 */
export function useLayoutOption<T>(
  name: string,
  read: (stored: unknown) => T,
  { whole = false } = {},
) {
  const { options } = useLayoutSettings();
  return [read(options.get(name)), (next: T | null) => options.set(name, next, whole)] as const;
}
