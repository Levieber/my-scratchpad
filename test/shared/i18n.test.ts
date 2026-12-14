import { describe, expect, test } from "bun:test";

import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/errors";
import { DICTIONARIES, en, ptBR, wordError } from "@/shared/i18n";

/** Each text's path and what it is. */
const shape = (value: unknown, path = ""): string[] =>
  typeof value !== "object" || value === null
    ? [`${path}:${typeof value}`]
    : Object.entries(value).flatMap(([key, v]) => shape(v, `${path}.${key}`));

const missing = (a: unknown, b: unknown) => {
  const has = new Set(shape(b));
  return shape(a).filter((text) => !has.has(text));
};

/** What the texts that need more than numbers are filled with. */
const ARGS: Record<string, unknown[]> = {
  "transfer.tally": ["note", 2, 2],
  "transfer.tooLarge": ["70.5", "64.0"],
  "views.aLayout": ["board"],
  "agents.list": [["«a»", "«b»"]],
};

/** Each text's path and words, the parameterised ones filled in with `n`. */
const texts = (value: unknown, n: number, path = ""): [string, string][] => {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") {
    const args = ARGS[path] ?? Array.from({ length: value.length }, () => n);
    return [[path, String((value as (...all: unknown[]) => unknown)(...args))]];
  }
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, v]) => texts(v, n, path ? `${path}.${key}` : key));
};

describe("dictionaries", () => {
  test("the comparison finds a text one side lacks", () => {
    expect(missing({ a: "x", b: { c: "y" } }, { a: "x", b: {} })).toEqual([".b.c:string"]);
  });

  test("neither language has a text the other lacks", () => {
    expect(missing(en, ptBR)).toEqual([]);
    expect(missing(ptBR, en)).toEqual([]);
  });

  // A text copied over in English passes both the type and the comparison above.
  test("the PWA's Portuguese says nothing just as English does", () => {
    // Words both languages use.
    const borrowed = new Set([
      "common.tags",
      "common.link",
      "shell.online",
      "shell.offlineState",
      "settings.app",
      "home.spaces",
      "notes.space",
      "notes.spaceLabel",
      "views.layout",
      "views.layoutIs",
      "groups.checklist",
      "groups.columnsExample",
      "groups.tagsExample",
      "history.diff",
      "shell.emptySearch",
      "editor.item",
    ]);
    const english = new Map(texts(en.web, 2));
    expect(
      texts(ptBR.web, 2).flatMap(([path, text]) =>
        text === english.get(path) && !borrowed.has(path) ? [`${path}: ${text}`] : [],
      ),
    ).toEqual([]);
  });

  test("the PWA's parameterised texts fill in, for one and for several", () => {
    for (const t of [en, ptBR])
      for (const n of [0, 1, 2]) {
        const broken = texts(t.web, n).filter(([, text]) => /undefined|NaN|\[object/.test(text));
        expect(broken).toEqual([]);
      }
  });

  test("every error code has a text in every language", () => {
    for (const [lang, t] of Object.entries(DICTIONARIES))
      for (const code of ERROR_CODES)
        expect([lang, code, Boolean((t.errors as Record<string, string>)[code])]).toEqual([
          lang,
          code,
          true,
        ]);
  });

  test("a numbered change says its name, place and total", () => {
    for (const t of Object.values(DICTIONARIES))
      expect(t.activity.numbered("«name»", 2, 3)).toMatch(/«name».*2.*3/);
  });
});

describe("an error worded from its code", () => {
  test("is the translation alone when the server says no more than the code", () => {
    const e = { code: "noteNotFound", message: ERROR_MESSAGES.noteNotFound };
    expect(wordError(ptBR, e)).toBe(ptBR.errors.noteNotFound);
  });

  test("is followed by the server's English when that says more", () => {
    expect(wordError(ptBR, { code: "invalidParam", message: "limit must be a number" })).toBe(
      `${ptBR.errors.invalidParam}: limit must be a number`,
    );
  });

  test("is the server's message in English, and for a code this build doesn't know", () => {
    const e = { code: "invalidParam", message: "limit must be a number" };
    expect(wordError(en, e)).toBe(e.message);
    expect(wordError(ptBR, { code: "fromTheFuture", message: "Something new" })).toBe(
      "Something new",
    );
    expect(wordError(ptBR, { message: "An older server's sentence" })).toBe(
      "An older server's sentence",
    );
  });
});
