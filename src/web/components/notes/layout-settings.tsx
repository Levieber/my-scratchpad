import { createContext, useContext } from "react";

import type { TotalsAnswer } from "@/shared/formula";
import type { TableColumn } from "@/shared/layouts";
import type { Note } from "@/web/lib/api";

/**
 * A layout's options (shared/domain.ts LAYOUT_OPTIONS) where it is shown: what is stored for it,
 * and setting one. A view keeps what is set as the server merges it (mergeViewOptions).
 */
export type LayoutOptions = {
  get: (name: string) => unknown;
  set: (name: string, next: unknown) => void;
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
  /** The note these notes are shown in (an embedded view's): a note under it doesn't name it. */
  here?: string | undefined;
  /** Pinned first, then by when they changed (the main list), rather than one plain list. */
  sections: boolean;
  /** The list is the whole screen: previews get a line more. */
  roomy: boolean;
  /** Inside a note: narrower grid cards. */
  compact: boolean;
  /** The page's toolbar holds the board's Columns picker (the main list), not the board. */
  columnsInToolbar?: boolean;
  /**
   * The search these notes are, which a group's "All N in …" narrows to open it whole; left out
   * where no search opens from (a shared note's page).
   */
  query?: string;
  /** The place gives a board a height of its own to fill and scroll in: the main list on a wide screen. */
  fills?: boolean;
  /** A board may lay its notes in a row per Space: the main list on a wide screen, every Space shown. */
  lanes?: boolean;
  /**
   * The totals a place already has (a shared note's page, where the server computed them over
   * shared notes only); left out where the app asks for them itself.
   */
  totals?: TotalsAnswer | null;
  /** Its search reads every Space, not the one the app has open (an embedded view's). */
  unscoped?: boolean;
  /** The inputs of the note it is in that have a field of their own (`pad-input`): not repeated above the view. */
  inputsFromNote?: ReadonlySet<string>;
  /** The zone its relative dates are read in, when its block fixes one. */
  zone?: string;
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
export function useLayoutOption<T>(name: string, read: (stored: unknown) => T) {
  const { options } = useLayoutSettings();
  return [read(options.get(name)), (next: T | null) => options.set(name, next)] as const;
}
