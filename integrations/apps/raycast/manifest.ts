// What Raycast reads from package.json to list the extension's commands, widget and preferences,
// written here so a value the code also uses (the default address) has one home. `bun manifest.ts`
// (run by `bun run dev` and `bun run build`) writes them into package.json, which `ray` reads; the
// dependencies there stay hand-kept, for Bun and Dependabot. A test fails while the two differ.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { DEFAULT_URL } from "./src/client";

type Dropdown = { title: string; value: string }[];

export const manifest = {
  commands: [
    {
      name: "search-notes",
      title: "Search Notes",
      description:
        "List and search notes; open, edit, append to, rename, pin, share, or delete them, and see their history.",
      mode: "view",
    },
    {
      name: "create-note",
      title: "Create Note",
      description: "Create a note with a title, body, and tags.",
      mode: "view",
    },
    {
      name: "create-from-template",
      title: "Create Note from Template",
      description: "Create a note from one of your templates.",
      mode: "view",
    },
    {
      name: "save-selection",
      title: "Save Selected Text",
      description: "Create a note from the text selected in the app you are using.",
      mode: "no-view",
    },
    {
      name: "save-clipboard",
      title: "Save Clipboard",
      description: "Create a note from the text you last copied.",
      mode: "no-view",
    },
    {
      name: "saved-searches",
      title: "Saved Searches",
      description: "Open the scratchpad's saved searches (views).",
      mode: "view",
    },
    {
      name: "quick-add",
      title: "Quick Add",
      description: "Create a note straight from the Raycast search bar.",
      mode: "no-view",
      arguments: [{ name: "text", placeholder: "Note text", type: "text", required: true }],
    },
  ],
  widgets: [
    {
      name: "notes",
      title: "Scratchy",
      description: "Your latest, pinned or tagged notes, each with a preview.",
      interval: "15m",
      preferences: [
        {
          name: "source",
          title: "Show",
          description: "Which notes the widget shows",
          type: "dropdown",
          required: false,
          default: "recent",
          data: [
            { title: "Most Recent", value: "recent" },
            { title: "Pinned", value: "pinned" },
            { title: "Tagged", value: "tag" },
          ] satisfies Dropdown,
        },
        {
          name: "tag",
          title: "Tag",
          description: "The tag to show when Show is Tagged, without the #",
          type: "textfield",
          required: false,
          placeholder: "ideas",
        },
        {
          name: "count",
          title: "Notes",
          description: "How many notes the widget shows",
          type: "dropdown",
          required: false,
          default: "3",
          // One note fills the card; a list holds at most twelve.
          data: ["1", "3", "6", "9", "12"].map((n) => ({
            title: n === "1" ? "1 note" : `${n} notes`,
            value: n,
          })) satisfies Dropdown,
        },
      ],
    },
  ],
  // No token: the extension signs in through the browser, and keeps what it gets in Raycast.
  preferences: [
    {
      name: "url",
      title: "Scratchpad URL",
      description: "Where your scratchpad server responds, such as https://pad.example.com",
      type: "textfield",
      required: true,
      placeholder: "https://pad.example.com",
      default: DEFAULT_URL,
    },
  ],
};

const PACKAGE = join(import.meta.dirname, "package.json");

/** Whether package.json already says what the manifest says, whatever its formatting. */
export const holdsManifest = (text: string) => {
  const held = JSON.parse(text) as Record<string, unknown>;
  return Object.entries(manifest).every(
    ([key, value]) => JSON.stringify(held[key]) === JSON.stringify(value),
  );
};

// Written, then formatted as the repository formats every file (oxfmt, from its root), so a
// written package.json passes `bun run lint` as it is.
if (process.argv[1] === import.meta.filename) {
  const text = readFileSync(PACKAGE, "utf8");
  if (!holdsManifest(text)) {
    writeFileSync(PACKAGE, JSON.stringify({ ...JSON.parse(text), ...manifest }, null, 2));
    execFileSync("bunx", ["oxfmt", PACKAGE], {
      cwd: join(import.meta.dirname, "../../.."),
      stdio: "inherit",
    });
  }
}
