// The documentation pages against the code they describe and against each other's language.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { ROOT, testServer } from "@test/support";
import { Glob } from "bun";

import { docsPages, searchDocs } from "@/server/manual/pages";
import * as ptBR from "@/server/manual/pt-BR/registries";
import { readSource } from "@/server/manual/render";
import { parseArchive } from "@/shared/archive";
import {
  COMPONENT_DOCS,
  COMPONENT_NAMES,
  COMPONENT_RULES,
  componentErrorsInBody,
  componentsInBody,
  inputsIn,
  leafComponents,
  parseComponentBlock,
  progressLines,
  statQueriesIn,
  viewsIn,
} from "@/shared/components";
import { DOCS_LANGS } from "@/shared/docs";
import { FUNCTION_DOCS } from "@/shared/formula-functions";
import { MCP_OPERATIONS, PAD_OPERATIONS } from "@/shared/operations";
import { parseQuery } from "@/shared/query";
import { SEARCH_OPERATORS } from "@/shared/search-operators";
import { SPECIAL_TAGS } from "@/shared/special-tags";
import { renderTemplate } from "@/shared/templates";

const MANUAL = join(ROOT, "src/server/manual");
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
    const reviewed = readSource(read("pt-BR", name)).fields["english"];
    // Read src/server/manual/pt-BR/<name>.md against the English, then set `english:` to this.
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
      expect([example, componentErrorsInBody(example)]).toEqual([example, []]);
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
    const files = blocks("json").map((text) => parseArchive(JSON.parse(text)));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files)
      expect(file).toMatchObject({ ok: true, archive: { notes: [{}], rejected: [] } });
  });

  test("every tool and command a page names is one there is", () => {
    const tools = new Set<string>(MCP_OPERATIONS);
    const commands = new Set<string>(PAD_OPERATIONS);
    for (const page of docsPages("en")) {
      const text = `${page.app}\n${page.advanced ?? ""}`;
      for (const [tool] of text.matchAll(/scratchpad_\w+/g))
        expect([page.name, tool, tools.has(tool)]).toEqual([page.name, tool, true]);
      for (const [, command] of text.matchAll(/`pad ([a-z]+)/g))
        expect([page.name, command, commands.has(command!)]).toEqual([page.name, command, true]);
    }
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
    // Read the group in src/server/manual/pt-BR/registries.ts, then set its hash in `REVIEWED`.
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
