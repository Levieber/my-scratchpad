import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { propertyReads } from "@test/property-reads";
import { PWA_GLOBS } from "@test/pwa-files";
import { zonelessDates } from "@test/zoneless-dates";
import { Glob } from "bun";

const ROOT = join(import.meta.dir, "..");

/**
 * The API-first rule, written down where it can fail a build: every client goes through the HTTP
 * API, and only the server touches the database. Each rule says why, so a failure explains itself.
 * Type-only imports are allowed everywhere — sharing a type couples nothing at runtime.
 */
type Rule = {
  /** Globs (from the repo root) the rule applies to. */
  files: string[];
  /** Test files too; most rules are about what ships, so they skip them. */
  withTests?: boolean;
  mayNotImport: { specifier: RegExp; because: string; except?: (string | RegExp)[] }[];
  /** Properties, spelled out from their root (`Bun.YAML`): a global needs no import. */
  mayNotRead?: { property: RegExp; because: string; except?: string[] }[];
};

/**
 * A folder of src/ and everything under it, however it is imported. Always by the `@/` alias:
 * `../` is forbidden below, and `./` only reaches a sibling in the same folder.
 */
const under = (path: string, { except }: { except?: string[] } = {}) =>
  new RegExp(`^@\\/${path}(\\/${except ? `(?!(${except.join("|")})(\\/|$))` : ""}.*)?$`);

/** These files of src/, however imported. One that isn't there would leave its rule holding nothing. */
const only = (...files: string[]) => {
  for (const file of files)
    if (!existsSync(join(ROOT, "src", file))) throw new Error(`no src/${file}: update this rule`);
  const paths = files.map((file) => file.replace(/\.tsx?$/, ""));
  return new RegExp(`^@\\/(${paths.join("|")})$`);
};

/** A folder kind (`server`, `storage`) wherever it is: in a module, in app/ or in shared/. */
const kind = (...names: string[]) =>
  new RegExp(`^@\\/(modules\\/[^/]+|app|shared)\\/(${names.join("|")})(\\/|$)`);
// One glob each: Bun's doesn't take a `/` inside braces, and finds nothing.
const filesOfKind = (name: string) => [
  `src/modules/*/${name}/**/*.ts`,
  `src/{app,shared}/${name}/**/*.ts`,
];

const CLIENTS = [
  ...PWA_GLOBS,
  "src/cli.ts",
  "src/cli/**/*.ts",
  "src/mcp.ts",
  "src/mcp/**/*.ts",
  "src/client/**/*.ts",
  "integrations/**/*.{ts,tsx}",
];

const SHARED_BECAUSE =
  "shared/ and a module's domain/ are what the server, the clients and the PWA all use: they know no process, so nothing in them may reach into one";

const ONE_PARSER =
  "TOML is read through src/shared/domain/toml.ts and YAML through src/shared/server/yaml.ts, so every file is read by the same rules and swapping a parser changes one file";

/**
 * Shared files that name what every module has: the API's schemas, its errors and what they say.
 * No others, and one that stops needing a module leaves the list.
 */
const NAMES_MODULES = [
  "src/shared/domain/domain.ts",
  "src/shared/domain/errors.ts",
  "src/shared/domain/rules.ts",
  "src/shared/domain/unknown-names.ts",
  "src/shared/i18n/en/web.ts",
  "src/shared/i18n/index.ts",
  "src/shared/i18n/pt-BR/index.ts",
  "src/shared/i18n/pt-BR/rules.ts",
  "src/shared/i18n/pt-BR/web.ts",
];

/** Controls of the design layer that reach into a module or app/ for one thing each; as above. */
const REACHING_CONTROLS = [
  "src/shared/ui/components/controls/multi-select-popover.tsx",
  "src/shared/ui/components/controls/select-popover.tsx",
  "src/shared/ui/components/frame/rail-item.tsx",
  "src/shared/ui/components/messages/error-boundary.tsx",
  "src/shared/ui/components/messages/loading.tsx",
  "src/shared/ui/components/messages/offline-notice.tsx",
];

const RULES: Rule[] = [
  {
    files: CLIENTS,
    mayNotImport: [
      {
        specifier: kind("server", "storage"),
        because:
          "clients go through the HTTP API: they never import the server, its routes or its database (API-first)",
        // `pad serve` starts the server process, and cli.ts the one it converts an image in;
        // neither calls the server in-process as a client.
        except: ["src/cli/commands/connection.ts", "src/cli.ts"],
      },
      { specifier: /^bun:sqlite$/, because: "only the server's storage opens SQLite" },
    ],
  },
  {
    files: PWA_GLOBS,
    mayNotImport: [
      { specifier: /^(bun|bun:.*|node:.*)$/, because: "the PWA runs in a browser" },
      {
        specifier: new RegExp(`${under("config").source}|${under("client").source}`),
        because:
          "they read process.env and ~/.config, which a browser doesn't have; use app/ui/helpers/api.ts",
      },
    ],
    mayNotRead: [{ property: /^Bun\b/, because: "the PWA runs in a browser" }],
  },
  {
    files: ["src/modules/*/ui/components/**/*.tsx", "src/{app,shared}/ui/components/**/*.tsx"],
    mayNotImport: [
      {
        specifier: only("app/ui/helpers/api.ts"),
        because:
          "components read and write through hooks (a module's ui/hooks/), which own caching, polling and failures; a component calling the API itself skips all three",
      },
    ],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    mayNotImport: [
      {
        specifier: /^@integrations\//,
        because:
          "the server's image is built from src/ alone (Dockerfile); only pad, which sets agents up, reaches integrations/",
        except: [/^src\/cli\//],
      },
    ],
  },
  {
    files: ["integrations/apps/**/*.{ts,tsx}"],
    mayNotImport: [
      {
        specifier: new RegExp(
          [
            under("client", { except: ["oauth"] }),
            ...["config", "cli", "mcp", "app"].map((n) => under(n)),
            kind("ui", "server", "storage"),
          ]
            .map((r) => r.source)
            .join("|"),
        ),
        because:
          "an app runs inside another program (Raycast): it takes types, error codes and sign-in from shared/ and client/oauth, which read no file or environment of pad's, and calls the API itself (docs/clients.md#connected-apps)",
      },
    ],
  },
  {
    files: filesOfKind("storage"),
    mayNotImport: [
      {
        specifier: kind("server"),
        because: "storage knows nothing about HTTP: routes depend on it, not the other way round",
      },
      {
        specifier: new RegExp(
          `${under("client").source}|${under("cli").source}|${under("mcp").source}`,
        ),
        because: "storage belongs to the server alone",
      },
      { specifier: only("shared/domain/errors.ts"), because: "the error codes are the HTTP API's" },
      { specifier: /^effect\/http(\/|$)/, because: "storage knows nothing about HTTP" },
    ],
  },
  {
    files: [...filesOfKind("server"), "src/server.ts"],
    mayNotImport: [
      {
        specifier: new RegExp(
          `${under("client").source}|${under("cli").source}|${under("mcp").source}`,
        ),
        because: "the server doesn't use the clients; it is what they talk to",
      },
    ],
  },
  {
    files: ["src/shared/**/*.{ts,tsx}"],
    mayNotImport: [
      {
        specifier: new RegExp(`${under("modules").source}|${under("app").source}`),
        because:
          "modules and app/ build on shared/, not the other way round: what one module alone uses lives in that module",
        except: [...NAMES_MODULES, ...REACHING_CONTROLS],
      },
    ],
  },
  {
    files: ["src/shared/{domain,diff,i18n}/**/*.ts", "src/modules/*/domain/**/*.ts"],
    mayNotImport: [
      { specifier: kind("server", "storage", "ui"), because: SHARED_BECAUSE },
      {
        specifier: new RegExp(
          ["app", "client", "cli", "mcp", "config"].map((name) => under(name).source).join("|"),
        ),
        because: SHARED_BECAUSE,
      },
      { specifier: /^@integrations\//, because: SHARED_BECAUSE },
      { specifier: /^effect\/(sql|http)/, because: SHARED_BECAUSE },
      { specifier: /^(bun|bun:.*|node:.*)$/, because: SHARED_BECAUSE },
    ],
    mayNotRead: [{ property: /^Bun\b/, because: SHARED_BECAUSE }],
  },
  {
    files: ["{src,integrations,scripts,test}/**/*.{ts,tsx}"],
    withTests: true,
    mayNotImport: [
      {
        specifier: /^(smol-toml|@iarna\/toml|yaml|js-yaml)(\/|$)/,
        because: ONE_PARSER,
        except: ["src/shared/domain/toml.ts"],
      },
    ],
    mayNotRead: [
      {
        property: /^Bun\.(TOML|YAML)\b/,
        because: ONE_PARSER,
        except: ["src/shared/server/yaml.ts"],
      },
    ],
  },
  {
    files: ["src/**/*.{ts,tsx}", "integrations/**/*.{ts,tsx}"],
    mayNotImport: [
      {
        specifier: /^@ui-sdk\//,
        because:
          "@ui-sdk/core is a devDependency for its pattern checker in the e2e tests; the app's controls are Base UI's",
      },
    ],
  },
  {
    files: ["src/**/*.{ts,tsx}", "integrations/**/*.{ts,tsx}"],
    mayNotImport: [
      {
        specifier: /^(effect|effect\/[a-z-]+|@effect\/[a-z-]+)$/,
        because:
          "a barrel loads every module it re-exports (Bun doesn't tree-shake at runtime), ~30 ms on each `pad` run; import the module, e.g. effect/Effect",
      },
    ],
  },
  {
    files: PWA_GLOBS,
    mayNotImport: [
      {
        specifier: /^(effect|@effect\/.*)(\/|$)/,
        because:
          "Effect stays out of the PWA bundle; the browser side is React state and the outbox (see docs/effect.md)",
      },
    ],
  },
  {
    files: PWA_GLOBS,
    mayNotImport: [
      {
        specifier: only(
          "modules/notes/ui/components/note-list.tsx",
          "modules/notes/ui/components/page-tree.tsx",
          "modules/views/ui/components/note-board.tsx",
          "modules/views/ui/components/note-table.tsx",
        ),
        because:
          "a layout is one component in every place (the main list, an embed, a shared note): show it through NoteLayout with the place's LayoutSettings, never a copy or a switch of your own",
        except: ["src/modules/views/ui/components/note-layout.tsx"],
      },
    ],
  },
  {
    files: PWA_GLOBS,
    mayNotImport: [
      {
        specifier: /^@base-ui\/react(\/|$)/,
        because:
          "only shared/ui/primitives/ wraps @base-ui/react; screens and the design layer never import the primitive library directly",
        except: [/^src\/shared\/ui\/primitives\//],
      },
      {
        specifier: under("shared/ui/primitives"),
        because:
          "only the design layer (shared/ui/components/) wraps shared/ui/primitives/; screens import from the design layer, so swapping the library changes one folder",
        except: [/^src\/shared\/ui\/(components|primitives)\//],
      },
    ],
  },
  {
    files: ["src/**/*.{ts,tsx}", "integrations/**/*.{ts,tsx}", "test/**/*.ts"],
    withTests: true,
    mayNotImport: [
      {
        specifier: /^\.\.\//,
        because:
          "climbing directories breaks when files move; import by alias (@/ for src, @integrations/ for integrations), `./` for a sibling",
      },
    ],
  },
];

type Import = { specifier: string; typeOnly: boolean };

/** Static imports/re-exports and dynamic `import()`, with whether they are type-only. */
function importsOf(source: string): Import[] {
  const found: Import[] = [];
  const statement = /^\s*(import|export)\s+(type\s+)?([\s\S]*?)\s*from\s*["']([^"']+)["']/gm;
  for (const [, , typeKeyword, clause = "", specifier = ""] of source.matchAll(statement)) {
    // `import { type A, type B } from` is type-only too; a default or namespace import never is.
    const named = /^\{([\s\S]*)\}$/.exec(clause.trim())?.[1];
    const allInlineTypes =
      named !== undefined &&
      named
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .every((s) => s.startsWith("type "));
    found.push({ specifier, typeOnly: Boolean(typeKeyword) || allInlineTypes });
  }
  for (const [, specifier = ""] of source.matchAll(/^\s*import\s+["']([^"']+)["']/gm)) {
    found.push({ specifier, typeOnly: false });
  }
  for (const [, specifier = ""] of source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) {
    found.push({ specifier, typeOnly: false });
  }
  return found;
}

function filesFor(globs: string[], withTests = false): string[] {
  const out = new Set<string>();
  for (const pattern of globs)
    for (const file of new Glob(pattern).scanSync({ cwd: ROOT })) out.add(file);
  // An app's installed packages and build are not its code.
  return [...out]
    .filter((f) => withTests || !f.endsWith(".test.ts"))
    .filter((f) => !/(^|\/)(node_modules|dist)\//.test(f))
    .toSorted();
}

describe("architecture", () => {
  for (const rule of RULES) {
    for (const file of filesFor(rule.files, rule.withTests)) {
      test(`${file} respects its import boundaries`, () => {
        const source = readFileSync(join(ROOT, file), "utf8");
        const violations = importsOf(source)
          .filter((i) => !i.typeOnly)
          .flatMap(({ specifier }) =>
            rule.mayNotImport
              .filter(
                (r) =>
                  r.specifier.test(specifier) &&
                  !r.except?.some((e) => (typeof e === "string" ? e === file : e.test(file))),
              )
              .map((r) => `${file} imports "${specifier}": ${r.because}`),
          );
        const barred = rule.mayNotRead?.filter((r) => !r.except?.includes(file)) ?? [];
        if (barred.length > 0)
          for (const read of propertyReads(file, source))
            for (const { property, because } of barred)
              if (property.test(read)) violations.push(`${file} reads ${read}: ${because}`);
        expect(violations).toEqual([]);
      });
    }
  }

  test("a boundary covers its whole folder, and only that folder", () => {
    const client = under("client");
    for (const specifier of ["@/client", "@/client/oauth"])
      expect([specifier, client.test(specifier)]).toEqual([specifier, true]);
    for (const specifier of ["@/clients", "@/app/client", "@/shared/client", "./client"])
      expect([specifier, client.test(specifier)]).toEqual([specifier, false]);

    const exceptOAuth = under("client", { except: ["oauth"] });
    for (const specifier of ["@/client/client", "@/client/forms"])
      expect([specifier, exceptOAuth.test(specifier)]).toEqual([specifier, true]);
    for (const specifier of ["@/client/oauth", "@/clients"])
      expect([specifier, exceptOAuth.test(specifier)]).toEqual([specifier, false]);

    const server = kind("server");
    for (const place of ["modules/notes", "app", "shared"])
      expect([place, server.test(`@/${place}/server/x`)]).toEqual([place, true]);
    for (const specifier of ["@/modules/notes/domain/server", "@/app/storage/store", "./server"])
      expect([specifier, server.test(specifier)]).toEqual([specifier, false]);
  });

  test("a shared file allowed to import a module or app/ does", () => {
    const needless = [...NAMES_MODULES, ...REACHING_CONTROLS].filter(
      (file) =>
        !importsOf(readFileSync(join(ROOT, file), "utf8")).some(
          (i) => !i.typeOnly && /^@\/(modules|app)\//.test(i.specifier),
        ),
    );
    expect(needless).toEqual([]);
  });

  test("shared/, app/ and modules/ hold folders, so a file is placed by what it is about", () => {
    const loose = filesFor(["src/{shared,modules,app}/*", "src/modules/*/*"], true);
    expect(loose).toEqual([]);
  });

  test("every glob of a rule matches at least one file (a typo would silently disable it)", () => {
    for (const glob of RULES.flatMap((rule) => rule.files))
      expect([glob, filesFor([glob]).length > 0]).toEqual([glob, true]);
  });

  test("the import parser sees what the rules rely on", () => {
    const parsed = importsOf(`
      import type { Note } from "../db";
      import { type A, type B } from "./db";
      import { Store, type NoteInput } from "./db";
      import {
        readError,
      } from "./errors";
      import "./side-effect";
      export { x } from "./server";
      const s = await import("./server");
    `);
    expect(parsed).toEqual([
      { specifier: "../db", typeOnly: true },
      { specifier: "./db", typeOnly: true },
      { specifier: "./db", typeOnly: false },
      { specifier: "./errors", typeOnly: false },
      { specifier: "./server", typeOnly: false },
      { specifier: "./side-effect", typeOnly: false },
      { specifier: "./server", typeOnly: false },
    ]);
  });
});

test("the property reader sees what the rules rely on", () => {
  const read = (source: string) => propertyReads("x.ts", source);
  for (const source of [
    "Bun.YAML.parse(text)",
    "Bun?.YAML!.parse(text)",
    'Bun["YAML"].parse(text)',
    "globalThis.Bun.YAML.parse(text)",
    "(Bun as any).YAML.parse(text)",
    'import { YAML } from "bun"; YAML.parse(text)',
    'import { YAML as Y } from "bun"; Y.parse(text)',
    'import * as B from "bun"; B.YAML.parse(text)',
    "const { YAML: Y } = Bun; Y.parse(text)",
    'const { YAML } = await import("bun");',
  ])
    expect([source, read(source).some((r) => /^Bun\.YAML\b/.test(r))]).toEqual([source, true]);
  for (const source of [
    "// Bun.YAML.parse(text)",
    'const words = "Bun.YAML.parse(text)";',
    'import type { YAML } from "bun";',
    "mine.Bun.YAML.parse(text)",
  ])
    expect([source, read(source).some((r) => r.startsWith("Bun"))]).toEqual([source, false]);
});

// Whatever reads an error's body reads its id too, or the person has nothing to report it by.
test("code that reads an API error reads the request's id", () => {
  // `error_description` is how OAuth's own endpoints say it.
  const readers = filesFor(["src/**/*.{ts,tsx}", "integrations/apps/**/*.{ts,tsx}"]).filter(
    (file) =>
      !/^src\/(shared|app|modules\/[^/]+)\/(server|storage|domain)\//.test(file) &&
      /\breadError\(|\["error_description"\]/.test(readFileSync(join(ROOT, file), "utf8")),
  );
  expect(readers.length).toBeGreaterThanOrEqual(4);
  const blind = readers.filter(
    (file) => !readFileSync(join(ROOT, file), "utf8").includes("REQUEST_ID_HEADER"),
  );
  expect(blind).toEqual([]);
});

/** A caught error's own words, as code that shows them would read them. */
const RAW_MESSAGE = /\b(?:e|err|error|ex|cause|reason|exception)\??\.message\b/;

// A browser's exception speaks English and to programmers, and quoting one can leak a note. The
// sign-in screen's `error` is no exception but a sentence already worded.
test("the PWA words a failure with `explain`, never with an exception's own message", () => {
  expect(RAW_MESSAGE.test("setFailed(error.message)")).toBe(true);
  expect(RAW_MESSAGE.test("setFailed(explain(error))")).toBe(false);
  const quoting = filesFor(PWA_GLOBS).filter((file) =>
    RAW_MESSAGE.test(readFileSync(join(ROOT, file), "utf8")),
  );
  expect(quoting).toEqual([
    "src/modules/access/ui/components/sign-in-screen.tsx",
    "src/shared/ui/helpers/api-error.ts",
  ]);
});

test("the reader of dates tells one that names its time zone from one that doesn't", () => {
  const read = (source: string) => zonelessDates("x.ts", source);
  for (const source of [
    "at.toLocaleDateString()",
    "at.toLocaleTimeString(locale)",
    'at?.toLocaleString(locale, { dateStyle: "medium" })',
    "new Intl.DateTimeFormat(locale, options)",
    "at.getHours()",
    "at.toDateString()",
  ])
    expect([source, read(source)]).toEqual([source, [source]]);
  for (const source of [
    "at.toLocaleDateString(locale, { timeZone })",
    'at.toLocaleString(locale, { ...options, timeZone: "UTC" })',
    "const day = { timeZone: zone } as const; new Intl.DateTimeFormat(locale, { ...day })",
    "at.getUTCHours()",
    "new Intl.NumberFormat(locale)",
    "// at.toLocaleDateString()",
  ])
    expect([source, read(source)]).toEqual([source, []]);
});

test("the reader of dates takes a name for the one in its scope, not for another's zone", () => {
  const worded = "new Intl.DateTimeFormat(locale, o)";
  const zoned = 'const o = { timeZone: "UTC" };';
  const read = (source: string) => zonelessDates("x.ts", source);
  for (const source of [
    `function a() { ${zoned} } function b(o) { ${worded}; }`,
    `${zoned} const b = (o) => ${worded};`,
    `${zoned} const b = ({ o }) => ${worded};`,
    `${zoned} const b = ({ x: [o] = [], ...rest }) => ${worded};`,
    `${zoned} const b = (o = {}) => ${worded};`,
    `${zoned} const b = (...o) => ${worded};`,
    `${zoned} function b() { const { o } = rest; ${worded}; }`,
    `${zoned} function b() { const o = {}; ${worded}; }`,
    `${zoned} for (const o of all) ${worded};`,
    `${zoned} try { go(); } catch (o) { ${worded}; }`,
    `{ ${zoned} } ${worded};`,
    `import { o } from "x"; function a() { ${zoned} } ${worded};`,
    `let o = { timeZone: "UTC" }; o = {}; ${worded};`,
    `const o = { ...o }; ${worded};`,
    // What a constant takes is looked up where the constant is, not where it is used.
    `const p = {}; const o = { ...p }; function b() { const p = { timeZone }; ${worded}; }`,
  ])
    expect([source, read(source)]).toEqual([source, [worded]]);
  for (const source of [
    `${zoned} function b() { if (x) { ${worded}; } }`,
    `${zoned} const b = ({ o: other }) => ${worded};`,
    `function a(o) {} ${zoned} ${worded};`,
    `function b() { const o = {}; } ${zoned} ${worded};`,
    `const p = { timeZone }; const o = { ...p }; function b(p) { ${worded}; }`,
  ])
    expect([source, read(source)]).toEqual([source, []]);
});

// Settings has a time zone, and a date worded without one goes by the device's instead.
test("the PWA names the time zone of every date it words", () => {
  const zoneless = filesFor(PWA_GLOBS).flatMap((file) =>
    zonelessDates(file, readFileSync(join(ROOT, file), "utf8")).map((call) => `${file}: ${call}`),
  );
  expect(
    zoneless,
    "Pass `timeZone`: the zone chosen in Settings for a moment, UTC for a day that has no time. A number is worded with Intl.NumberFormat",
  ).toEqual([
    // A number.
    "src/modules/blocks/ui/components/stat-card.tsx: count.toLocaleString(locale)",
    // Only when no zone is chosen in Settings, which means the device's.
    "src/modules/notes/ui/helpers/listing.ts: at.toLocaleString(locale)",
    "src/modules/notes/ui/helpers/listing.ts: at.toLocaleDateString(locale)",
  ]);
});

/** The names under which a file that uses the browser's stores keeps something in them. */
const keptNames = (source: string) => {
  if (!/\b(localStorage|sessionStorage|indexedDB|caches)\b/.test(source)) return [];
  return [
    ...source.matchAll(/(?<!slot=)["'`]((?:pad|scratchpad)-[a-z0-9-]+)/g),
    ...source.matchAll(/\b(?:setItem|open)\(\s*["'`]([^"'`]+)/g),
    ...source.matchAll(/\b(?:\w*KEY|PREFIX)\s*=\s*["'`]([^"'`]+)/g),
  ].map((match) => match[1]!);
};

test("the reader of what the browser keeps finds a name however it is given", () => {
  for (const source of [
    'localStorage.setItem("mine", v)',
    'const KEY = "mine"; localStorage.getItem(KEY)',
    "const VIEW_KEY = `mine`; sessionStorage.setItem(VIEW_KEY, v)",
    'indexedDB.open("mine", 1)',
    'await caches.open("mine")',
  ])
    expect([source, keptNames(source)]).toEqual([source, ["mine"]]);
  expect(keptNames('const KEY = "mine"')).toEqual([]);
});

// Someone else may sign in on the same browser: what is an account's has to go, or wait for it.
test("everything the browser keeps is the device's, or says what keeps it to its account", () => {
  const device = "how this device likes the app: no text, title or id of a note";
  const kept = {
    "pad-editor-font": device,
    "pad-editor-mode": device,
    "pad-files": "account: each file has its account's name on it, and only that one sends it",
    "pad-in-app": device,
    "pad-lang": device,
    "pad-last-currency": device,
    "pad-layout": device,
    "pad-outbox": "account: a list has its account's name on it, and only that one sends it",
    "pad-rail-collapsed": device,
    "pad-records": device,
    "pad-theme": device,
    "pad-time-zone": device,
    "pad-view-layouts": "device: a layout for each saved view, by the view's id and never its name",
    "scratchpad-images": "account: erased when it signs out or its session ends",
    "scratchpad-received": "nobody's yet: the next page that opens signed in takes it out",
    "scratchpad-v4":
      "account: what the API answered is erased when it signs out or its session ends",
  };
  const found = [...filesFor(PWA_GLOBS), "public/sw.js"].flatMap((file) =>
    keptNames(readFileSync(join(ROOT, file), "utf8")),
  );
  expect(
    [...new Set(found)].toSorted(),
    "Say whose it is here. An account's has its name on it or is erased when it signs out (test/e2e/session.test.ts)",
  ).toEqual(Object.keys(kept));
});

// bun's own `test` leaves nothing behind when a browser test fails.
test("browser tests take `test` from test/e2e/support", () => {
  const own = [...new Glob("test/e2e/*.test.ts").scanSync({ cwd: ROOT })].filter((file) =>
    /import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*"bun:test"/.test(
      readFileSync(join(ROOT, file), "utf8"),
    ),
  );
  expect(own).toEqual([]);
});

test("a test sits where the code it covers does, so neither is moved without the other", () => {
  const folders = new Set(
    [...new Glob("test/{app,modules,shared}/**/*.test.{ts,tsx}").scanSync({ cwd: ROOT })].map(
      (file) => dirname(file).replace(/^test\//, "src/"),
    ),
  );
  expect(folders.size).toBeGreaterThan(20);
  expect([...folders].filter((folder) => !existsSync(join(ROOT, folder)))).toEqual([]);
});

test("a new operation states what it takes and answers as schemas, not in a description of its own", () => {
  const openapi = readFileSync(join(ROOT, "src/modules/docs/server/api/openapi.ts"), "utf8");
  const byHand = openapi.match(/operationId:/g)?.length;
  // Lower it as operations move to `operation()` (src/modules/docs/server/api/operation.ts).
  expect(
    byHand,
    "More than before: declare the new one with `operation()` instead. Fewer: lower the number here",
  ).toBe(90);
});

test("a property test is a law, which says what it claims, on whose word and what it leaves out", () => {
  const apart = [...new Glob("test/**/*.{ts,tsx}").scanSync({ cwd: ROOT })]
    .filter((file) => file !== "test/laws.ts")
    .filter((file) => /\bfc\.(?:assert|check)\(/.test(readFileSync(join(ROOT, file), "utf8")));
  expect(apart, "Write these with `law()`, from test/laws.ts").toEqual([]);
});
