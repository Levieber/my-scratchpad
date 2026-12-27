// The documentation pages against the code they describe and against each other's language.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { ROOT, testServer } from "@test/support";
import { Glob } from "bun";

import { componentProblems } from "@/modules/blocks/domain/component-problems";
import {
  COMPONENT_DOCS,
  COMPONENT_NAMES,
  COMPONENT_RULES,
  componentsInBody,
  inputsIn,
  leafComponents,
  parseComponentBlock,
  progressLines,
  statQueriesIn,
  viewsIn,
} from "@/modules/blocks/domain/components";
import { parseArchive } from "@/modules/data/domain/archive";
import { DOCS_LANGS, formatDocsPage } from "@/modules/docs/domain/docs";
import { docsPages, searchDocs } from "@/modules/docs/server/manual/pages";
import * as ptBR from "@/modules/docs/server/manual/pt-BR/registries";
import { FUNCTION_DOCS } from "@/modules/formulas/domain/formula-functions";
import { renderTemplate } from "@/modules/notes/domain/templates";
import { SPECIAL_TAGS } from "@/modules/properties/domain/special-tags";
import { parseQuery } from "@/modules/search/domain/query";
import { SEARCH_OPERATORS } from "@/modules/search/domain/search-operators";
import { DICTIONARIES } from "@/shared/i18n";
import { readFrontmatter } from "@/shared/server/yaml";

const MANUAL = join(ROOT, "src/modules/docs/server/manual");
const fileOf = (lang: string, name: string) => join(MANUAL, lang, `${name}.md`);
const read = (lang: string, name: string) =>
  readFileSync(fileOf(lang, name), "utf8").replaceAll("\r\n", "\n");
const NAMES = docsPages("en").map((page) => page.name);

const hash = (text: string) =>
  new Bun.CryptoHasher("sha256").update(text).digest("hex").slice(0, 12);

const fences = (text: string) => text.match(/^(`{3,}).*\n[\s\S]*?^\1$/gm) ?? [];
const outside = (text: string) =>
  fences(text).reduce((rest, block) => rest.replace(block, ""), text);

/** What a page and its translation share: headings by level, examples, and what the code fills in. */
const shapeOf = (source: string) => ({
  parts: source.split("<!-- advanced -->").map((part) => ({
    headings: (outside(part).match(/^#+(?= )/gm) ?? []).join(" "),
    fences: fences(part),
    fills: (part.match(/<<[^>]+>>/g) ?? []).toSorted(),
  })),
});

describe("the documentation pages", () => {
  test.each([...DOCS_LANGS])("every file in %s is a page, and every page has one", (lang) => {
    const files = [...new Glob("*.md").scanSync({ cwd: join(MANUAL, lang) })];
    expect(files.map((file) => basename(file, ".md")).toSorted()).toEqual(NAMES.toSorted());
  });

  test.each(NAMES)("%s has the same headings, examples and names in both languages", (name) => {
    expect(shapeOf(read("pt-BR", name))).toEqual(shapeOf(read("en", name)));
  });

  test.each(NAMES)("%s: its Portuguese was reviewed against the English there is", (name) => {
    const reviewed = readFrontmatter(read("pt-BR", name)).fields["english"];
    // Read src/modules/docs/server/manual/pt-BR/<name>.md against the English, then set `english:` to this, in quotes.
    expect(reviewed).toBe(hash(read("en", name)));
  });

  test.each([...DOCS_LANGS])("every page in %s has its title, summary and both parts", (lang) => {
    for (const page of docsPages(lang)) {
      for (const text of [page.title, page.summary, page.app]) expect(text).toMatch(/\S/);
      expect([page.name, `${page.app}${page.advanced}`]).not.toEqual([
        page.name,
        expect.stringContaining("undefined"),
      ]);
    }
  });

  test("every component has a page with its fields and examples", () => {
    for (const name of COMPONENT_NAMES)
      expect([name, read("en", name).includes(`<<component:${name}>>`)]).toEqual([name, true]);
  });

  test("every example block is one the app shows, and searches with operators it reads", () => {
    const examples = docsPages("en")
      .flatMap((page) => fences(`${page.app}\n${page.advanced ?? ""}`))
      .filter((block) => block.startsWith("````markdown"))
      .map((block) => block.split("\n").slice(1, -1).join("\n"));
    expect(examples.length).toBeGreaterThan(COMPONENT_NAMES.length);
    for (const example of examples) {
      expect([example, componentProblems(example)]).toEqual([example, []]);
      const components = componentsInBody(example);
      expect([example, components.length > 0]).toEqual([example, true]);
      const queries = [
        ...viewsIn(components).flatMap((view) => view.query ?? []),
        ...statQueriesIn(components),
        ...components.flatMap((c) => ("query" in c.data && c.data.query ? [c.data.query] : [])),
      ];
      // An operator written wrong is searched as words: `date:this-month` without its `#`.
      for (const query of queries) expect([query, parseQuery(query).text]).toEqual([query, ""]);
    }
  });
});

describe("links between pages", () => {
  test.each([...DOCS_LANGS])(
    "each in %s is to a file that is a page, and opens it in the app",
    (lang) => {
      let links = 0;
      for (const name of NAMES) {
        const source = read(lang, name);
        // By file, so it works on GitHub too.
        expect([name, source.match(/\]\(\/docs/g)]).toEqual([name, null]);
        for (const [, to = ""] of source.matchAll(/\]\(([^):/]+)\)/g)) {
          expect([name, NAMES]).toEqual([name, expect.arrayContaining([to.replace(/\.md$/, "")])]);
          links++;
        }
      }
      expect(links).toBeGreaterThan(10);
      const page = docsPages(lang).find(({ name }) => name === "install-a-server")!;
      expect(page.app).toContain("](/docs/backups)");
      expect(page.app).not.toContain(".md)");
    },
  );
});

// Someone whose server is down, or who has none yet, reads these on GitHub, where nothing is filled in.
describe("the pages about running a server", () => {
  const pages = (lang: (typeof DOCS_LANGS)[number]) =>
    docsPages(lang).filter(({ group }) => group === "server");
  const texts = (value: unknown): string[] =>
    typeof value === "string"
      ? [value]
      : value && typeof value === "object"
        ? Object.values(value).flatMap(texts)
        : [];

  test.each([...DOCS_LANGS])("in %s are plain Markdown, whole outside the app", (lang) => {
    expect(pages(lang).length).toBeGreaterThan(0);
    // With the ones they send the reader to.
    const linked = pages(lang).flatMap(({ name }) =>
      [...read(lang, name).matchAll(/\]\(([a-z-]+)\.md\)/g)].map(([, to = ""]) => to),
    );
    expect(linked).toContain("install-pad");
    for (const name of new Set([...pages(lang).map((page) => page.name), ...linked]))
      expect([name, outside(read(lang, name)).match(/<<|<!--/g)]).toEqual([name, null]);
  });

  test.each([...DOCS_LANGS])("in %s name the app's places as the app does", (lang) => {
    const labels = new Set(texts(DICTIONARIES[lang].web));
    const paths = pages(lang).flatMap(({ app }) =>
      [...app.matchAll(/\*\*([^*]+ › [^*]+)\*\*/g)].map(([, path = ""]) => path),
    );
    expect(paths.length).toBeGreaterThan(5);
    for (const path of paths)
      expect([path, path.split(" › ").filter((label) => !labels.has(label))]).toEqual([path, []]);
  });

  test("as text have no part named after the app, where none of it is done", () => {
    for (const page of pages("en"))
      expect([page.name, formatDocsPage(page).includes("# In the app")]).toEqual([
        page.name,
        false,
      ]);
  });
});

describe("the pages' examples", () => {
  const ENTRY_TAGS = ["entry", "date:2026-12-05", "finished:2026-12-05", "amount:brl-42.50"];
  const blocks = (language: string, ticks = 3) =>
    docsPages("en")
      .flatMap((page) => fences(`${page.app}\n${page.advanced ?? ""}`))
      .filter((block) => block.startsWith(`${"`".repeat(ticks)}${language}\n`))
      .map((block) => block.split("\n").slice(1, -1).join("\n"));

  test("each piece of a block is one a pad-view reads, formulas included", () => {
    const pieces = blocks("toml");
    expect(pieces.length).toBeGreaterThan(3);
    for (const piece of pieces)
      expect([piece, parseComponentBlock("pad-view", undefined, `query = "#x"\n${piece}`)]).toEqual(
        [piece, expect.objectContaining({ status: "ok" })],
      );
  });

  test("the server works out every total and formula an example has", async () => {
    const server = await testServer();
    try {
      const body = { title: "Entry", tags: ENTRY_TAGS };
      await fetch(new URL("/api/notes", server.url), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      let asked = 0;
      for (const example of blocks("markdown", 4)) {
        const components = componentsInBody(example);
        const inputs = inputsIn(components).map(({ name, value }) => `${name}=${value}`);
        for (const { data } of leafComponents(components)) {
          const lines = [
            ...("total" in data && data.total ? [data.total] : []),
            ...("current" in data ? progressLines(data) : []),
            ...("totals" in data ? (data.totals ?? []) : []),
          ];
          const formulas = "formulas" in data ? (data.formulas ?? []) : [];
          if (!lines.length && !formulas.length) continue;
          const query = new URLSearchParams({ q: "#entry" });
          for (const line of lines.length ? lines : ["Notes = count()"])
            query.append("total", line);
          for (const line of formulas) query.append("formula", line);
          for (const input of inputs) query.append("input", input);
          if ("group" in data && data.group && "total" in data) query.set("group", data.group);
          if (formulas.length) query.set("sort", "date");
          const answer = await fetch(new URL(`/api/totals?${query}`, server.url));
          expect([lines, formulas, answer.status, await answer.json()]).toEqual([
            lines,
            formulas,
            200,
            expect.anything(),
          ]);
          asked++;
        }
      }
      expect(asked).toBeGreaterThan(5);
    } finally {
      await server.stop();
    }
  });

  test("the file the import guide shows is imported whole", () => {
    const files = blocks("json")
      .map((text): unknown => JSON.parse(text))
      .filter(Array.isArray)
      .map(parseArchive);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files)
      expect(file).toMatchObject({ ok: true, archive: { notes: [{}], rejected: [] } });
  });

  test("each placeholder the templates page names is filled in, and no other", () => {
    const text = docsPages("en").find((page) => page.name === "templates")?.advanced ?? "";
    const named = [...new Set(text.match(/\{\{\w+\}\}/g))];
    const made = renderTemplate(
      { title: "T", body: named.join(" "), tags: [] },
      "2026-01-02T03:04:05Z",
    );
    expect(named.length).toBe(4);
    expect(made.body).not.toContain("{{");
  });
});

describe("the registries in Portuguese", () => {
  const ENGLISH: Record<keyof typeof ptBR.REVIEWED, unknown> = {
    ...(Object.fromEntries(
      COMPONENT_DOCS.map((doc) => [
        doc.name,
        [doc.summary, doc.fields.map((f) => f.description), doc.examples.map((e) => e.title)],
      ]),
    ) as Record<(typeof COMPONENT_NAMES)[number], unknown>),
    rules: COMPONENT_RULES,
    operators: SEARCH_OPERATORS.map((o) => o.meaning),
    tags: SPECIAL_TAGS,
    functions: Object.values(FUNCTION_DOCS).map((f) => f.meaning),
  };

  test("each was reviewed against the English there is", () => {
    // Read the group in src/modules/docs/server/manual/pt-BR/registries.ts, then set its hash in `REVIEWED`.
    expect(ptBR.REVIEWED).toEqual(
      Object.fromEntries(
        Object.entries(ENGLISH).map(([name, text]) => [name, hash(JSON.stringify(text))]),
      ) as typeof ptBR.REVIEWED,
    );
  });

  test("each component has every field and example", () => {
    for (const doc of COMPONENT_DOCS) {
      const { fields, examples } = ptBR.COMPONENTS[doc.name];
      expect([doc.name, Object.keys(fields)]).toEqual([doc.name, doc.fields.map((f) => f.name)]);
      expect([doc.name, examples.length]).toEqual([doc.name, doc.examples.length]);
    }
    expect(ptBR.RULES.length).toBe(COMPONENT_RULES.length);
  });
});

describe("searching the pages", () => {
  const names = (q: string, lang: (typeof DOCS_LANGS)[number] = "en") =>
    searchDocs(q, lang).map((page) => page.name);

  test("no words list every page, in order", () => {
    expect(names("")).toEqual(NAMES);
  });

  test("a page needs every word, and one with them in its title comes first", () => {
    expect(names("chart")[0]).toBe("pad-chart");
    expect(names("chart nowherewritten")).toEqual([]);
  });

  test("case and accents don't matter", () => {
    expect(names("FORMULARIO", "pt-BR")[0]).toBe("pad-form");
  });
});
