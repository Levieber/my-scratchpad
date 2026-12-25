// What a person reads in the PWA comes from the dictionaries (src/shared/i18n/): a text written
// out in a ui/ folder would stay in one language.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { pwaFiles } from "@test/pwa-files";
import { literals } from "@test/shared/ui/literals";

/** What the scan takes for text and isn't, or reads the same in every language. */
const SAME_EVERYWHERE: Record<string, string[]> = {
  // An author's name, as `author:human` searches it.
  "src/modules/editor/ui/components/history.tsx": ["human"],
  // Attributes of the rendered markdown.
  "src/modules/editor/ui/components/markdown-elements.tsx": ["data-source", "aria-label"],
  // What a browser calls dragged files.
  "src/modules/editor/ui/helpers/file-edit.ts": ["Files"],
  // Keys, spelled the same on every keyboard.
  "src/app/ui/components/home/home-page.tsx": ["Mod+K"],
  "src/modules/search/ui/components/search-box.tsx": ["Mod+K"],
  "src/shared/ui/helpers/keys.ts": ["Ctrl", "Control", "Mod", "Meta"],
  // Names of things.
  "src/app/ui/components/settings/about-section.tsx": ["Bun", "llms.txt"],
  "src/shared/ui/helpers/app-name.ts": ["Scratchpad"],
  "src/shared/ui/helpers/device.ts": [
    "Edge",
    "Opera",
    "Firefox",
    "Chrome",
    "Safari",
    "Android",
    "Windows",
    "Linux",
  ],
  "src/app/ui/components/rail/app-rail.tsx": ["Scratchpad"],
  // Each language by its own name.
  "src/app/ui/components/settings/language-section.tsx": ["English", "Português (Brasil)"],
  // Query keys and a note's field.
  "src/app/ui/helpers/queries.ts": ["notes", "title"],
  // Cities, as time zones name them.
  "src/app/ui/helpers/time-zone.ts": [
    "Asmara",
    "Atikokan",
    "Nuuk",
    "Kolkata",
    "Kathmandu",
    "Yangon",
    "Ho Chi Minh",
    "Faroe",
    "Kyiv",
    "Kanton",
    "Pohnpei",
    "Chuuk",
  ],
};

const found = (path: string, source: string) => literals(path, source).map((l) => l.text);

describe("the PWA's texts", () => {
  test("the scan finds text in JSX, in an attribute and in a sentence", () => {
    expect(found("a.tsx", "const a = <p>Hello there</p>;")).toEqual(["Hello there"]);
    expect(found("a.tsx", 'const a = <input placeholder="search" />;')).toEqual(["search"]);
    expect(found("a.ts", "const a = (n) => `${n} notes were found.`;")).toEqual([
      "notes were found.",
    ]);
    expect(found("a.ts", 'const a = ok ? "A view has it" : "name it has";')).toEqual([
      "A view has it",
      "name it has",
    ]);
    expect(found("a.tsx", 'const a = <p>{version ?? "unknown"}</p>;')).toEqual(["unknown"]);
  });

  test("the scan passes over classes, keys and what only a developer reads", () => {
    const code = `
      const a = <p className="flex items-center gap-2" data-slot="pad-rail" />;
      const b = cn("text-sm font-semibold", "rounded-md");
      if (a === "note.edit") console.error("Something went wrong here.");
      throw new Error("This should never happen.");
    `;
    expect(found("a.tsx", code)).toEqual([]);
  });

  test("none is written out in the code", () => {
    const written = pwaFiles()
      // The dev-only workbench, which no build ships.
      .filter((path) => !path.includes("/dev/"))
      .toSorted()
      .flatMap((path) =>
        literals(path, readFileSync(path, "utf8"))
          .filter((l) => !SAME_EVERYWHERE[path]?.includes(l.text))
          .map((l) => `${path}:${l.line} ${l.text}`),
      );
    expect(written).toEqual([]);
  });

  test("no exception outlives the text it was for", () => {
    const unused = Object.entries(SAME_EVERYWHERE).flatMap(([path, texts]) => {
      const written = new Set(found(path, readFileSync(path, "utf8")));
      return texts.filter((x) => !written.has(x)).map((x) => `${path}: ${x}`);
    });
    expect(unused).toEqual([]);
  });
});
