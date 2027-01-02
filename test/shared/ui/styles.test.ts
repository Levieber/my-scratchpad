import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";

import tailwind from "@scripts/tailwind";
import { __unstable__loadDesignSystem } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { PWA_GLOBS, pwaFiles } from "@test/pwa-files";
import { ROOT } from "@test/support";

// What a phone and its owner's settings need from the styling, checked on the CSS the page
// actually gets (Tailwind compiled from the components) and on the class lists of the components
// themselves, shadcn's (shared/ui/primitives/) included: its variants are where most controls get their
// size. test/e2e/layout.test.ts measures the rendered page in a browser.
const PAGE = join(ROOT, "src/app/ui/index.html");
const STYLES = join(ROOT, "src/shared/ui/styles");
const html = readFileSync(PAGE, "utf8");

/** Every .tsx and .ts file of the PWA, by path. */
const sources = pwaFiles().map((file) => ({
  file,
  text: readFileSync(join(ROOT, file), "utf8"),
}));

const source = (file: string) => sources.find((s) => s.file === file)?.text ?? "";

let css = "";
beforeAll(async () => {
  const build = await Bun.build({ entrypoints: [PAGE], plugins: [tailwind] });
  const sheet = build.outputs.find((o) => o.path.endsWith(".css"));
  if (!build.success || !sheet) throw new AggregateError(build.logs, "the PWA didn't build");
  css = await sheet.text();
}, 30_000);

test("the CSS is compiled by the Tailwind this project pins, not one bundled in a plugin", () => {
  // bun-plugin-tailwind 0.1.2 carried 4.1.14 of its own, so newer utilities compiled to nothing.
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  expect(css).toContain(`tailwindcss v${pkg.dependencies.tailwindcss}`);
});

test("Tailwind reads every file of the PWA: a class in one it misses has no style", () => {
  const sheet = readFileSync(join(STYLES, "index.css"), "utf8");
  const globs = [...sheet.matchAll(/^@source "([^"]+)";/gm)].map(([, pattern = ""]) => pattern);
  const read = new Scanner({
    sources: globs.map((pattern) => ({ base: STYLES, pattern, negated: false })),
  });
  read.scan();
  const files = new Set(read.files.map((file) => relative(ROOT, file)));
  expect(pwaFiles().filter((file) => !files.has(file))).toEqual([]);
});

/** Every innermost rule as its selector (or at-rule) and declarations. */
const rules = () =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector = "", body = ""]) => ({
    selector: selector.trim(),
    declarations: Object.fromEntries(
      body
        .split(";")
        .map((d) => d.split(/:(.+)/s).map((s) => s.trim()))
        .filter(([name, value]) => name && value),
    ) as Record<string, string>,
  }));

/** Every string literal in the PWA's sources that holds a class list naming an opacity. */
const opacityClasses = () =>
  sources.flatMap(({ file, text }) =>
    [...text.matchAll(/"([^"\n]*\bopacity-[^"\n]*)"/g)].flatMap(([, list = ""]) =>
      list.split(/\s+/).map((c) => ({ file, c })),
    ),
  );

describe("text size", () => {
  test("sizes are in rem, so the reader's text size setting applies", () => {
    const inPx = rules().flatMap(({ selector, declarations }) =>
      ["font-size", "font"]
        .filter((p) => /^\d*\.?\d+px\b/.test(declarations[p] ?? ""))
        .map((p) => `${selector} { ${p}: ${declarations[p]} }`),
    );
    expect(inPx).toEqual([]);
  });

  test("form fields are at least 1rem: iOS Safari zooms into smaller ones when focused", () => {
    // The base rule every field gets, unless a class on it says more.
    const base = rules().find(
      (r) =>
        /\binput\b/.test(r.selector) &&
        /\btextarea\b/.test(r.selector) &&
        r.declarations["font-size"],
    );
    expect(base?.declarations["font-size"]).toBe("max(1rem, 1em)");
    // No field sets a smaller size, at any breakpoint: neither shadcn's Input and Textarea (whose
    // own classes shrink them from `md:`) nor any use of them.
    // (`file:` styles the file picker's button, not what is typed.)
    const small =
      /(^|[\s"])(?!file:)([\w[\]=-]+:)*text-(xs|sm|\[0?\.\d+rem\]|\[\d+px\])(?=[\s"]|$)/;
    const fields = sources.flatMap(({ file, text }) =>
      [...text.matchAll(/<(input|textarea|Input|Textarea|InputPrimitive)\b[\s\S]*?\/>/g)].map(
        ([el]) => ({ file, el }),
      ),
    );
    for (const ui of ["input.tsx", "textarea.tsx"])
      expect(fields.some(({ file }) => file === `src/shared/ui/primitives/${ui}`)).toBe(true);
    expect(fields.filter(({ el }) => small.test(el)).map(({ file }) => file)).toEqual([]);
  });

  test("the viewport never disables zoom", () => {
    const viewport = /<meta name="viewport" content="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(viewport).toContain("width=device-width");
    expect(viewport).not.toMatch(/maximum-scale|user-scalable/);
  });
});

/** Tailwind's spacing scale: `h-6` is 6 x 0.25rem = 24 px. */
const px = (n: string) => Number(n) * 4;

/** The height a class list gives (`h-N`, `size-N`, `min-h-N`), in px; 0 when it sets none. */
const height = (classes: string) =>
  Math.max(
    0,
    ...[...classes.matchAll(/(?:^|\s)(?:h|size|min-h)-(\d+(?:\.\d+)?)(?=\s|$)/g)].map(
      ([, n = ""]) => px(n),
    ),
  );

describe("tap targets (WCAG 2.2: 24 x 24 px)", () => {
  // Each `size` of a shadcn control, as its cva lists it.
  const sizes = (file: string) => {
    // The `size` block, however it is indented: it ends at the first line holding only `},`.
    const block = /size:\s*\{([\s\S]*?)\n\s*\},/.exec(source(file))?.[1] ?? "";
    return [...block.matchAll(/^\s*"?([\w-]+)"?:\s*"([^"]*)"/gm)].map(
      ([, name = "", classes = ""]) => ({
        name,
        classes,
      }),
    );
  };

  for (const file of [
    "src/shared/ui/primitives/button.tsx",
    "src/shared/ui/primitives/toggle.tsx",
    "src/shared/ui/components/content/chip.tsx",
  ])
    test(`every size of ${file} is at least 24 px tall`, () => {
      const all = sizes(file);
      // Found, so the check below checks something (the chips have one size).
      expect(all.length).toBeGreaterThan(0);
      expect(all.filter(({ classes }) => height(classes) < 24).map(({ name }) => name)).toEqual([]);
    });

  test("Switch is at least 24 px tall", () => {
    expect(height(source("src/shared/ui/primitives/switch.tsx"))).toBeGreaterThanOrEqual(24);
  });

  test("no Button, Toggle or toggle group item is made smaller where it is used", () => {
    const shrunk = sources.flatMap(({ file, text }) =>
      [
        ...text.matchAll(
          /<(Button|IconButton|Toggle|ToggleGroupItem|SingleChoiceItem|MultiChoiceItem|ChipToggle|ChipButton)\b(?:[^<>]|=>)*?className="([^"]*)"/g,
        ),
      ]
        .filter(([, , classes = ""]) => height(classes) > 0 && height(classes) < 24)
        .map(([, el, classes]) => `${file}: <${el} className="${classes}">`),
    );
    expect(shrunk).toEqual([]);
  });
});

describe("narrow screens", () => {
  test("a grid track of 1fr can't shrink below its content: columns use minmax(0, 1fr)", () => {
    // shadcn's CardHeader makes room for a CardAction beside its title, which the app never puts
    // in a card: that track is never laid out.
    const unused = /card-action/;
    const bare = rules().flatMap(({ selector, declarations }) =>
      !unused.test(selector) && /(^|\s)1fr(\s|$)/.test(declarations["grid-template-columns"] ?? "")
        ? [`${selector}: ${declarations["grid-template-columns"]}`]
        : [],
    );
    expect(bare).toEqual([]);
  });
});

describe("hover", () => {
  test("only a wide screen with a mouse hides anything until hover, never a phone", () => {
    // desktop-mouse (index.css) is the one place hovering is assumed.
    const variant = /@custom-variant desktop-mouse \(([^;]*)\);/.exec(
      readFileSync(join(STYLES, "index.css"), "utf8"),
    )?.[1];
    expect(variant).toContain("hover: hover");
    expect(variant).toContain("pointer: fine");
    expect(variant).toContain("min-width");
    // A pseudo-element (`after:`, `before:`) is decoration, such as the tabs' underline, not
    // content kept from a phone. Nor are the loading indicators, aria-hidden marks of a wait that
    // fade in and out (shared/ui/components/messages/loading-bar.tsx); what waits is said by `aria-busy`.
    const hidden = opacityClasses()
      .filter(
        ({ file, c }) =>
          file !== "src/shared/ui/components/messages/loading-bar.tsx" &&
          /(^|:)opacity-0$/.test(c) &&
          !c.startsWith("desktop-mouse:") &&
          !/(^|:)(after|before):/.test(c),
      )
      .map(({ file, c }) => `${file}: ${c}`);
    expect(hidden).toEqual([]);
    expect(opacityClasses().some(({ c }) => c === "desktop-mouse:opacity-0")).toBe(true);
  });
});

// The design system: the app's own components take their radii, text
// sizes, focus ring and scrollbars from the tokens in index.css, as shadcn's do. shadcn's own
// files (shared/ui/primitives/) are copied whole and left out.
describe("design system", () => {
  const ours = () => sources.filter(({ file }) => !file.startsWith("src/shared/ui/primitives/"));
  const theme = readFileSync(join(STYLES, "index.css"), "utf8");
  /** Every class in the app's own sources matching `pattern`, as `file: class`. */
  const using = (pattern: RegExp) =>
    ours().flatMap(({ file, text }) =>
      [...text.matchAll(pattern)].map(([c]) => `${file}: ${c.trim()}`),
    );

  test("the palette is Warm Notebook's, in light and in dark", () => {
    // The two blocks of variables: light at :root, dark inside its `@variant dark`.
    const [, light = "", dark = ""] =
      /:root \{([^}]*)\}\s*(?:\/\*[\s\S]*?\*\/\s*)?:root \{\s*@variant dark \{([^}]*)\}/.exec(
        theme,
      ) ?? [];
    const vars = (block: string) =>
      Object.fromEntries(
        [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
      );
    expect(vars(light)).toMatchObject({
      "--background": "#f6f4ef",
      "--rail": "#efece5",
      "--card": "#ffffff",
      "--popover": "#ffffff",
      "--foreground": "#1c1917",
      "--muted": "#ece8df",
      "--muted-foreground": "#5e584f",
      "--border": "#e3ded4",
      "--input": "#868076",
      "--primary": "#b83d14",
      "--primary-foreground": "#ffffff",
      "--accent": "#f8e8df",
      "--accent-foreground": "#9a3110",
      "--destructive": "#b91c1c",
      "--success": "#157347",
      "--warning": "#8a5a00",
      "--scrollbar": "#cbc5ba",
      "--radius": "0.625rem",
    });
    expect(vars(dark)).toMatchObject({
      "--background": "#161513",
      "--rail": "#1c1a17",
      "--card": "#211f1c",
      "--popover": "#262320",
      "--foreground": "#edeae4",
      "--muted": "#292622",
      "--muted-foreground": "#a09a90",
      "--border": "#322e29",
      "--input": "#7e786e",
      "--primary": "#f0884c",
      "--primary-foreground": "#161513",
      "--accent": "#38261c",
      "--accent-foreground": "#f6a574",
      "--destructive": "#f87171",
      "--success": "#34d399",
      "--warning": "#fbbf24",
      "--scrollbar": "#4b4741",
    });
    // A diff's row tint is a whisper of its bar's color, in each theme.
    for (const block of [light, dark]) {
      expect(vars(block)["--diff-add-bg"]).toMatch(
        /^rgb\(from var\(--success\) r g b \/ [6-8]%\)$/,
      );
      expect(vars(block)["--diff-del-bg"]).toMatch(
        /^rgb\(from var\(--destructive\) r g b \/ [6-8]%\)$/,
      );
    }
  });

  test("the radius scale is derived from --radius, which shadcn's components read too", () => {
    for (const step of ["sm", "md", "lg", "xl"])
      expect(theme).toMatch(
        new RegExp(`--radius-${step}: calc\\(var\\(--radius\\) \\* [\\d.]+\\);`),
      );
  });

  test("corners come from the radius scale, not a radius of their own", () => {
    expect(using(/(^|[\s"'`])([\w-]+:)*rounded(-[a-z]+)*-(card|\[[^\]]+\])(?=[\s"'`]|$)/g)).toEqual(
      [],
    );
  });

  test("text sizes come from the type scale, not a size of their own", () => {
    // Sized relative to the text around it (`text-[0.9em]`) is still the scale's.
    expect(using(/(^|[\s"'`])([\w-]+:)*text-\[[\d.]+(rem|px)\]/g)).toEqual([]);
  });

  test("a hand-made control shows the same focus ring as shadcn's, from the focus-ring utilities", () => {
    expect(using(/(^|[\s"'`])([\w-]+:)*focus-visible:([\w-]+:)*outline-(?!none)[\w-]+/g)).toEqual(
      [],
    );
    expect(rules().some((r) => r.selector.includes(".focus-ring"))).toBe(true);
  });

  test("Input, Textarea and InputGroup transition border-color and box-shadow together", () => {
    for (const file of [
      "src/shared/ui/primitives/input.tsx",
      "src/shared/ui/primitives/textarea.tsx",
      "src/shared/ui/components/controls/input-group.tsx",
    ]) {
      const text = source(file);
      expect([file, text.includes("transition-[color,border-color,box-shadow]")]).toEqual([
        file,
        true,
      ]);
      expect([file, text.includes("transition-[color,box-shadow]")]).toEqual([file, false]);
    }
  });

  test("popups close immediately without lingering animate-out phases", () => {
    for (const file of [
      "src/shared/ui/primitives/autocomplete.tsx",
      "src/shared/ui/primitives/popover.tsx",
      "src/shared/ui/primitives/dropdown-menu.tsx",
      "src/shared/ui/primitives/context-menu.tsx",
      "src/shared/ui/primitives/dialog.tsx",
    ]) {
      const text = source(file);
      expect([file, /data-closed:(animate-out|fade-out|zoom-out)/.test(text)]).toEqual([
        file,
        false,
      ]);
    }
  });

  test("a pressed toggle looks the same everywhere: the look is Toggle's, not each use's", () => {
    // The chips add a primary border to it (shared/ui/components/content/chip.tsx); nothing else restyles it. A chosen
    // radio of a RadioToggleGroup is a pressed toggle too.
    const pressed = using(/(^|[\s"'`])([\w-]+:)*aria-(pressed|checked):[\w/-]+/g).filter(
      (c) => !c.startsWith("src/shared/ui/components/content/chip.tsx"),
    );
    expect(pressed).toEqual([]);
  });

  test("a link looks like a link in one place: QuietLink, or a link inside a note", () => {
    const own = [
      "src/shared/ui/components/content/quiet.tsx",
      "src/modules/editor/ui/components/markdown-elements.tsx",
      "src/modules/editor/ui/components/note-link.tsx",
    ];
    const underlined = using(/(^|[\s"'`])([\w-]+:)*underline(?=[\s"'`]|$)/g).filter(
      (c) => !own.some((file) => c.startsWith(file)),
    );
    expect(underlined).toEqual([]);
  });

  test("scrollbars are thin and take the palette's color, light and dark", () => {
    // Tailwind's scrollbar utilities on every element (index.css, base layer).
    const all = rules().find((r) => r.selector === "*" && r.declarations["scrollbar-width"]);
    expect(all?.declarations).toMatchObject({
      "scrollbar-width": "thin",
      "--tw-scrollbar-thumb": "var(--scrollbar)",
      "--tw-scrollbar-track": "transparent",
      "scrollbar-color": "var(--tw-scrollbar-thumb) var(--tw-scrollbar-track)",
    });
    expect(theme.match(/--scrollbar:/g)).toHaveLength(2);
    // A browser without `scrollbar-color` (Safari before 26.2) draws the same bar from its own
    // pseudo-elements; one that has it ignores them.
    expect(css).toMatch(/@supports +not \(scrollbar-color: *auto\)/);
    const bar = (part: string) =>
      rules().find((r) =>
        r.selector.split(",").some((s) => s.trim().endsWith(`::-webkit-scrollbar${part}`)),
      );
    expect(bar("")?.declarations).toMatchObject({ width: "10px", height: "10px" });
    expect(bar("-thumb")?.declarations["background-color"]).toBe("var(--scrollbar)");
    expect(bar("-track")?.declarations["background-color"]).toMatch(/^(transparent|#0000)$/);
  });

  test("a scroll column keeps its scrollbar's gutter, and so does the column lined up with it", () => {
    for (const utility of ["scroll-column", "aligned-column"])
      expect(
        rules().find((r) => r.selector === `.${utility}`)?.declarations["scrollbar-gutter"],
      ).toBe("stable");
  });

  test("styles outside ui/ read only the app's state vocabulary, never a library's own", () => {
    // Only the app's state attributes (data-open, data-checked, data-pressed, data-disabled,
    // data-highlighted, data-orientation): never Base UI's data-popup-open, Radix's data-[state=…],
    // shadcn's aria-expanded: trigger look or data-vertical:/data-horizontal:.
    const pattern =
      /(^|[\s"'`])([\w/-]+:)*(data-popup-open|data-\[state=[^\]]+\]|aria-expanded|data-vertical|data-horizontal):[\w/[\]-]+/g;
    const leaks = ours().flatMap(({ file, text }) =>
      [...text.matchAll(pattern)].map(([c]) => `${file}: ${c.trim()}`),
    );
    expect(leaks).toEqual([]);
  });

  test("every data-slot names its role under the app's own pad- prefix, never a library's", () => {
    const slots = sources.flatMap(({ file, text }) => [
      ...[...text.matchAll(/\bdata-slot="([^"]+)"/g)].map(([, name = ""]) => ({ file, name })),
      ...[...text.matchAll(/"data-slot":\s*"([^"]+)"/g)].map(([, name = ""]) => ({ file, name })),
      ...[...text.matchAll(/\bslot:\s*"([^"]+)"/g)].map(([, name = ""]) => ({ file, name })),
      ...[...text.matchAll(/\bdata-\[slot=([^\]]+)\]/g)].map(([, name = ""]) => ({ file, name })),
    ]);
    expect(slots.length).toBeGreaterThan(20);
    const foreign = slots
      .filter(({ name }) => !name.startsWith("pad-"))
      .map(({ file, name }) => `${file}: ${name}`);
    expect(foreign).toEqual([]);
  });

  test("classes are written as Tailwind writes them, so a newer utility replaces an arbitrary value", async () => {
    // Tailwind's own canonical form (what its editor extension suggests): `scrollbar-gutter-both`
    // over `[scrollbar-gutter:stable_both-edges]`, `wrap-break-word` over the deprecated
    // `break-words`. Through its unstable API: a Tailwind upgrade that moves it fails here first.
    const system = await __unstable__loadDesignSystem(theme, { base: STYLES });
    const scanner = new Scanner({
      sources: [
        ...PWA_GLOBS.map((pattern) => ({ base: ROOT, pattern, negated: false })),
        { base: join(ROOT, "src/shared/ui/primitives"), pattern: "**/*", negated: true },
      ],
    });
    const valid = scanner.scan().filter((c) => system.candidatesToCss([c])[0]);
    const rewritten = valid.flatMap((c) => {
      const [canonical] = system.canonicalizeCandidates([c], { rem: 16 });
      return canonical && canonical !== c ? [`${c} → ${canonical}`] : [];
    });
    expect(rewritten).toEqual([]);
  });
});

/** Where red text isn't an error told, so it needs no card, and why. */
const RED_TEXT: Record<string, string> = {
  "src/modules/activity/ui/components/agent-actions.tsx": "a button that revokes",
  "src/modules/editor/ui/components/history-diff.tsx": "what a change removed",
  "src/modules/editor/ui/components/history-version.tsx": "what a change removed",
  "src/modules/editor/ui/components/history.tsx": "how many lines a change removed",
  "src/modules/editor/ui/components/markdown-elements.tsx": "highlighted code",
  "src/modules/views/ui/components/group-parts.tsx": "a group over its limit, beside its count",
  "src/modules/properties/ui/components/property-values.tsx": "a value a view's rule highlights",
  "src/shared/ui/components/controls/button.tsx": "a button that deletes",
  "src/shared/ui/components/controls/form-field.tsx": "what is wrong with a field, under it",
  "src/shared/ui/components/messages/notice.tsx": "the icon of an error",
};

test("an error is told by a card, a notice or its field, not in red text of its own", () => {
  const red = sources
    .filter(
      ({ file, text }) =>
        !/\/(primitives|components\/dev)\//.test(file) && text.includes("text-destructive"),
    )
    .map(({ file }) => file);
  expect(red.toSorted()).toEqual(Object.keys(RED_TEXT).toSorted());
});
