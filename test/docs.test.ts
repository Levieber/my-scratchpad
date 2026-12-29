// Keeps internal documentation links and the OpenAPI route list from drifting apart.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { ROOT } from "@test/support";
import { Glob } from "bun";
import { parseSync } from "oxc-parser";

import { openapi } from "@/modules/docs/server/api/openapi";
import { GROUP_BY_SHAPES } from "@/shared/domain/domain";
import { readFrontmatter } from "@/shared/server/yaml";

const DOC_GLOBS = [
  "AGENTS.md",
  "README.md",
  "CONTRIBUTING.md",
  "docs/*.md",
  "contracts/*",
  "checklists/*",
  ".agents/skills/**/*.md",
];
const LOCAL_LINK = /\]\((?!https?:)[^)\s]+\)/;
const REPO_PATH_PREFIX =
  /^(?:src|test|scripts|docs|contracts|checklists|integrations|public|repos|\.agents|\.claude|\.github|\.infra)\//;
const NON_LITERAL_PATH = /[<>*{}[\]|]|\.\.\.|…|\s|:/;
/** Add `<!-- docs-ignore -->` on a line to skip an intentional example or placeholder path. */
const IGNORE_MARKER = "<!-- docs-ignore -->";

/** Files a skill keeps apart, as `<skill>/references/<file>`, each with why only some runs need it. */
const REFERENCES: Record<string, string> = {};

/** What examples import that is made up on purpose, so that it stays true when the code changes. */
const MADE_UP = new Set(["@/modules/labels/domain/labels"]);

/** Skills that still send the agent to another file to be understood. */
const STILL_LINKING = [
  "dependencies",
  "design-audit",
  "design-components",
  "mockup-first",
  "prototype",
  "screenshots",
  "videos",
];

/** Whether a path is there, as written or as an import leaves out its extension. */
const isThere = (path: string) =>
  ["", ".ts", ".tsx"].some((end) => existsSync(join(ROOT, path + end)));

/** Strips fenced code blocks so example snippets aren't checked as links or paths. */
function withoutFences(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, ""));
}

/** Strips fenced code blocks and inline code spans so example markdown isn't checked as links. */
function withoutCode(markdown: string): string {
  return withoutFences(markdown).replace(/`[^`\n]+`/g, "");
}

describe("documentation links", () => {
  const files = [
    ...new Set(DOC_GLOBS.flatMap((g) => [...new Glob(g).scanSync({ cwd: ROOT })])),
  ].toSorted();

  const skills = [...new Glob(".agents/skills/*/SKILL.md").scanSync({ cwd: ROOT, dot: true })]
    .map((file) => file.split("/").at(-2)!)
    .toSorted();
  const references = [
    ...new Glob("*/references/**/*").scanSync({ cwd: join(ROOT, ".agents/skills") }),
  ];
  const skillText = (name: string) =>
    readFileSync(join(ROOT, ".agents/skills", name, "SKILL.md"), "utf8");

  test("finds docs to check", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  test("every skill is named after its folder, so one can't be a copy of another", () => {
    expect(skills.length).toBeGreaterThan(0);
    const named = skills.map((folder) => readFrontmatter(skillText(folder)).fields["name"]);
    expect(named).toEqual(skills);
  });

  test("every skill's description reaches the agent whole, which is all it chooses a skill by", () => {
    const wrong = skills.flatMap((name) => {
      // Refuses a value that YAML would cut at a `#` without a word.
      const { fields } = readFrontmatter(skillText(name));
      const unknown = Object.keys(fields).filter((f) => f !== "name" && f !== "description");
      const { length } = fields["description"] ?? "";
      return [
        ...unknown.map((field) => `${name}: ${field} isn't a field of the format`),
        ...(length > 0 && length <= 1024 ? [] : [`${name}: ${length} characters, of 1 to 1024`]),
      ];
    });
    expect(wrong).toEqual([]);
  });

  test("a skill is enough by itself: it links no file here, and keeps none apart without a reason", () => {
    const linking = skills.filter(
      (name) =>
        LOCAL_LINK.test(withoutCode(skillText(name))) ||
        references.some((file) => file.startsWith(`${name}/`) && !(file in REFERENCES)),
    );
    // Equal, not contained: one that stops linking leaves the list, which only gets shorter.
    expect(linking.toSorted()).toEqual(STILL_LINKING);
  });

  test("a file a skill keeps apart is opened by one of its steps, and leads to no other", () => {
    const wrong = Object.entries(REFERENCES).flatMap(([file, reason]) => {
      if (!references.includes(file)) return [`${file}: isn't there`];
      const [skill, ...path] = file.split("/");
      const text = readFileSync(join(ROOT, ".agents/skills", file), "utf8");
      return [
        ...(reason.trim() ? [] : [`${file}: has no reason`]),
        ...(skillText(skill!).includes(`\`${path.join("/")}\``)
          ? []
          : [`${file}: no step names it`]),
        ...(LOCAL_LINK.test(withoutCode(text)) ? [`${file}: links another file`] : []),
      ];
    });
    expect(wrong).toEqual([]);
  });

  test("every relative Markdown link resolves to an existing file", () => {
    const broken: string[] = [];
    for (const file of files) {
      const text = withoutCode(readFileSync(join(ROOT, file), "utf8"));
      for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        const raw = match[1]!;
        if (/^(https?:|mailto:|file:|#)/.test(raw)) continue;
        const target = raw.split("#")[0]!;
        if (!target) continue;
        const resolved = resolve(dirname(join(ROOT, file)), target);
        if (!existsSync(resolved)) broken.push(`${file} -> ${raw}`);
      }
    }
    expect(broken).toEqual([]);
  });

  test("every backticked repo path resolves to an existing file or directory", () => {
    const broken: string[] = [];
    for (const file of files) {
      const lines = withoutFences(readFileSync(join(ROOT, file), "utf8")).split("\n");
      for (const [i, line] of lines.entries()) {
        if (line.includes(IGNORE_MARKER)) continue;
        for (const match of line.matchAll(/`([^`\n]+)`/g)) {
          const raw = match[1]!.trim();
          if (!REPO_PATH_PREFIX.test(raw) || NON_LITERAL_PATH.test(raw)) continue;
          const target = raw.split("#")[0]!.replace(/\/$/, "");
          if (!target || existsSync(join(ROOT, target))) continue;
          broken.push(`${file}:${i + 1} -> ${raw}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  test("every repo path inside a command exists, in a sentence or in a code block", () => {
    const broken = files.flatMap((file) => {
      let fenced = false;
      return readFileSync(join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) => {
          if (/^\s*```/.test(line)) {
            fenced = !fenced;
            return [];
          }
          if (line.includes(IGNORE_MARKER)) return [];
          const commands = fenced ? [line] : [...line.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]!);
          return commands
            .filter((command) => /\s/.test(command.trim()))
            .flatMap((command) => command.split(/[\s"'(),;=]+/))
            .map((word) => word.replace(/^\.\//, "").replace(/[.:]$/, ""))
            .filter((word) => REPO_PATH_PREFIX.test(word) && !NON_LITERAL_PATH.test(word))
            .filter((word) => !isThere(word.split("#")[0]!))
            .map((word) => `${file}:${i + 1} -> ${word}`);
        });
    });
    expect(broken).toEqual([]);
  });

  test("every file named without its folder exists somewhere", () => {
    const names = new Set(
      ["*", "{src,test,scripts,integrations,.infra,.github}/**/*"]
        .flatMap((glob) => [...new Glob(glob).scanSync({ cwd: ROOT, dot: true })])
        .filter((file) => !file.includes("node_modules/"))
        .map((file) => file.split("/").at(-1)!),
    );
    const broken = files.flatMap((file) =>
      withoutFences(readFileSync(join(ROOT, file), "utf8"))
        .split("\n")
        .flatMap((line, i) =>
          line.includes(IGNORE_MARKER)
            ? []
            : [...line.matchAll(/`([\w.-]+\.(?:tsx?|js|sh))`/g)]
                .filter(([, name]) => !names.has(name!))
                .map(([, name]) => `${file}:${i + 1} -> ${name}`),
        ),
    );
    expect(broken).toEqual([]);
  });

  // An example that someone runs as written goes wrong without a word when what it imports moves.
  test("every file of this repository that an example imports exists", () => {
    const broken = files.flatMap((file) =>
      [...readFileSync(join(ROOT, file), "utf8").matchAll(/```[\s\S]*?```/g)]
        .flatMap(([block]) => [
          ...block.matchAll(/from "((?:@(?:test|scripts|integrations|public)?\/|\.\/)[^"]+)"/g),
        ])
        .map(([, from]) => from!)
        .filter((from) => {
          if (MADE_UP.has(from)) return false;
          const path = from
            .replace(/^@\//, "src/")
            .replace(/^@(test|scripts|integrations|public)\//, "$1/")
            .replace(/^\.\//, "");
          return !isThere(path);
        })
        .map((from) => `${file} -> ${from}`),
    );
    expect(broken).toEqual([]);
  });
});

// Whoever uses the app, the API, `pad` or an agent has no checkout to open: they have the app's
// documentation.
test("no text the app, the API, pad, MCP or an agent's setup shows names a file in docs/", () => {
  const naming = [
    "src/**/*.{ts,tsx}",
    "src/modules/docs/server/starter/**/*.md",
    "integrations/**/*.{ts,tsx}",
    "integrations/agents/**/*.md",
  ]
    .flatMap((glob) => [...new Glob(glob).scanSync({ cwd: ROOT })])
    .filter((file) => !file.includes("node_modules/"))
    .filter((file) => {
      const source = readFileSync(join(ROOT, file), "utf8");
      const named = [...source.matchAll(/\bdocs\/[\w-]+\.md/g)];
      if (named.length === 0 || file.endsWith(".md")) return named.length > 0;
      const { comments } = parseSync(file, source);
      return named.some(({ index }) => !comments.some((c) => c.start <= index && index < c.end));
    });
  expect(naming).toEqual([]);
});

describe("OpenAPI matches live server /api routes", () => {
  const routeFiles = ["src/modules/*/server/*.ts", "src/app/server/*.ts"].flatMap((glob) => [
    ...new Glob(glob).scanSync({ cwd: ROOT }),
  ]);

  /** Normalizes `:param` route syntax to OpenAPI `{param}`. */
  const toOpenApiPath = (path: string) => path.replace(/:(\w+)/g, "{$1}");

  /** Reads every `resource("/api/...", <needs>, { METHOD: ... })` declaration in a `server/` folder. */
  function liveRoutes(): Map<string, Set<string>> {
    const found = new Map<string, Set<string>>();
    const resourceCall = /resource\(\s*(?:\/\*[\s\S]*?\*\/\s*)?"(\/api\/[^"]+)"/g;
    for (const file of routeFiles) {
      const source = readFileSync(join(ROOT, file), "utf8");
      const matches = [...source.matchAll(resourceCall)];
      for (const [i, match] of matches.entries()) {
        const path = toOpenApiPath(match[1]!);
        const start = match.index ?? 0;
        const end = matches[i + 1]?.index ?? source.length;
        const slice = source.slice(start, end);
        const methods = found.get(path) ?? new Set<string>();
        // Match only handler object keys (`GET:`, `POST:`, etc.) — not scope maps with quotes/comments.
        for (const m of slice.matchAll(/(?:^|[\s,{])(GET|POST|PUT|PATCH|DELETE)\s*:/g)) {
          methods.add(m[1]!.toLowerCase());
        }
        found.set(path, methods);
      }
    }
    return found;
  }

  test("every live /api route and method is listed in openapi.ts", () => {
    const live = liveRoutes();
    const missing: string[] = [];
    for (const [path, methods] of live) {
      const docOps = (openapi.paths as Record<string, Record<string, unknown> | undefined>)[path];
      if (!docOps) {
        missing.push(`${path} (missing path)`);
        continue;
      }
      for (const method of methods) {
        if (!(method in docOps)) missing.push(`${method.toUpperCase()} ${path}`);
      }
    }
    expect(missing).toEqual([]);
  });

  test("every /api path in openapi.ts exists in server routes", () => {
    const live = liveRoutes();
    const extra = Object.keys(openapi.paths)
      .filter((p) => p.startsWith("/api/") && !live.has(p))
      .toSorted();
    expect(extra).toEqual([]);
  });
});

describe("OpenAPI matches the view options the server checks", () => {
  const { options } = openapi.components.schemas.View.properties;

  test("every shape of groupBy is described with its fields", () => {
    const described = options.properties.groupBy.oneOf.map((shape) => [
      shape.properties.by.const,
      Object.keys(shape.properties).toSorted(),
    ]);
    const checked = GROUP_BY_SHAPES.map((shape) => [
      shape.fields.by.literal,
      Object.keys(shape.fields).toSorted(),
    ]);
    expect(described).toEqual(checked);
  });
});
