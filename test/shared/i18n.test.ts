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
      "notes.spaces",
      "notes.spaceLabel",
      "views.layout",
      "views.layoutIs",
      "groups.checklist",
      "groups.columnsExample",
      "groups.tagsExample",
      "write.checklist",
      "write.link",
      "history.diff",
    ]);
    /** Each plain text's path and words. */
    const texts = (value: unknown, path: string): [string, string][] =>
      typeof value === "string"
        ? [[path, value]]
        : typeof value === "object" && value !== null
          ? Object.entries(value).flatMap(([key, v]) => texts(v, path ? `${path}.${key}` : key))
          : [];
    const english = new Map(texts(en.web, ""));
    expect(
      texts(ptBR.web, "").flatMap(([path, text]) =>
        text === english.get(path) && !borrowed.has(path) ? [`${path}: ${text}`] : [],
      ),
    ).toEqual([]);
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
