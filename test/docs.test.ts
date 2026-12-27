// Keeps internal documentation links and the OpenAPI route list from drifting apart.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { ROOT } from "@test/support";
import { Glob } from "bun";
import { parseSync } from "oxc-parser";

import { openapi } from "@/modules/docs/server/api/openapi";
import { GROUP_BY_SHAPES } from "@/shared/domain/domain";

const DOC_GLOBS = [
  "AGENTS.md",
  "README.md",
  "CONTRIBUTING.md",
  "docs/*.md",
  "contracts/*",
  "checklists/*",
  ".agents/skills/**/*.md",
];
const REPO_PATH_PREFIX =
  /^(?:src|test|scripts|docs|contracts|checklists|integrations|public|repos|\.agents|\.claude|\.github|\.infra)\//;
const NON_LITERAL_PATH = /[<>*{}[\]|]|\.\.\.|…|\s|:/;
/** Add `<!-- docs-ignore -->` on a line to skip an intentional example or placeholder path. */
const IGNORE_MARKER = "<!-- docs-ignore -->";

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

  test("finds docs to check", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  test("every skill is named after its folder, so one can't be a copy of another", () => {
    const skills = [...new Glob(".agents/skills/*/SKILL.md").scanSync({ cwd: ROOT, dot: true })];
    const named = skills.map((file) => [
      /^name: (.+)$/m.exec(readFileSync(join(ROOT, file), "utf8"))?.[1],
      file.split("/").at(-2),
    ]);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter(([name, folder]) => name !== folder)).toEqual([]);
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
