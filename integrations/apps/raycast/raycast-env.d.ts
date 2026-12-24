/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** Scratchpad URL - Where your scratchpad server responds, such as https://pad.example.com */
  "url": string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `search-notes` command */
  export type SearchNotes = ExtensionPreferences & {}
  /** Preferences accessible in the `create-note` command */
  export type CreateNote = ExtensionPreferences & {}
  /** Preferences accessible in the `create-from-template` command */
  export type CreateFromTemplate = ExtensionPreferences & {}
  /** Preferences accessible in the `save-selection` command */
  export type SaveSelection = ExtensionPreferences & {}
  /** Preferences accessible in the `save-clipboard` command */
  export type SaveClipboard = ExtensionPreferences & {}
  /** Preferences accessible in the `saved-searches` command */
  export type SavedSearches = ExtensionPreferences & {}
  /** Preferences accessible in the `quick-add` command */
  export type QuickAdd = ExtensionPreferences & {}
}

declare namespace Preferences {
  namespace Widgets {
    export type Notes = ExtensionPreferences & {
  /** Show - Which notes the widget shows */
  "source": "recent" | "pinned" | "tag",
  /** Tag - The tag to show when Show is Tagged, without the # */
  "tag"?: string,
  /** Notes - How many notes the widget shows */
  "count": "1" | "3" | "6" | "9" | "12"
}
  }
}

declare namespace Arguments {
  /** Arguments passed to the `search-notes` command */
  export type SearchNotes = {}
  /** Arguments passed to the `create-note` command */
  export type CreateNote = {}
  /** Arguments passed to the `create-from-template` command */
  export type CreateFromTemplate = {}
  /** Arguments passed to the `save-selection` command */
  export type SaveSelection = {}
  /** Arguments passed to the `save-clipboard` command */
  export type SaveClipboard = {}
  /** Arguments passed to the `saved-searches` command */
  export type SavedSearches = {}
  /** Arguments passed to the `quick-add` command */
  export type QuickAdd = {
  /** Note text */
  "text": string
}
}

