import { describe, expect, test } from "bun:test";

import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/errors";
import { DICTIONARIES, en, type Lang, pickLang, plural, ptBR, wordError } from "@/shared/i18n";

const isPlural = (v: object): v is Record<string, string> =>
  "other" in v && Object.values(v).every((form) => typeof form === "string");

/** Each text's path and what it is; a plural is one text, whatever forms its language has. */
const shape = (value: unknown, path = ""): string[] =>
  typeof value !== "object" || value === null
    ? [`${path}:${typeof value}`]
    : isPlural(value)
      ? [`${path}:plural`]
      : Object.entries(value).flatMap(([key, v]) => shape(v, `${path}.${key}`));

const missing = (a: unknown, b: unknown) => {
  const has = new Set(shape(b));
  return shape(a).filter((text) => !has.has(text));
};

const plurals = (value: unknown, path = ""): [string, Record<string, string>][] =>
  typeof value !== "object" || value === null
    ? []
    : isPlural(value)
      ? [[path, value]]
      : Object.entries(value).flatMap(([key, v]) => plurals(v, `${path}.${key}`));

describe("dictionaries", () => {
  test("the comparison finds a text one side lacks", () => {
    expect(missing({ a: "x", b: { c: "y" } }, { a: "x", b: {} })).toEqual([".b.c:string"]);
  });

  test("neither language has a text the other lacks", () => {
    expect(missing(en, ptBR)).toEqual([]);
    expect(missing(ptBR, en)).toEqual([]);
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

  test("every plural has each form its language asks for", () => {
    for (const [lang, t] of Object.entries(DICTIONARIES)) {
      const { pluralCategories } = new Intl.PluralRules(lang).resolvedOptions();
      expect(plurals(t).length).toBeGreaterThan(0);
      for (const [path, forms] of plurals(t))
        for (const category of pluralCategories)
          expect([lang, path, category, Boolean(forms[category])]).toEqual([
            lang,
            path,
            category,
            true,
          ]);
    }
  });

  test("a count picks its form and writes the number as the language does", () => {
    expect(plural(en, en.cli.notes, 1)).toBe("1 note");
    expect(plural(en, en.cli.notes, 1234)).toBe("1,234 notes");
    expect(plural(ptBR, ptBR.cli.notes, 1)).toBe("1 nota");
    expect(plural(ptBR, ptBR.cli.notes, 1234)).toBe("1.234 notas");
  });
});

describe("the language", () => {
  const cases: [Record<string, string>, string, Lang][] = [
    [{ PAD_LANG: "pt-BR", LANG: "en_US.UTF-8" }, "en-US", "pt-BR"],
    [{ PAD_LANG: "en", LANG: "pt_BR.UTF-8" }, "pt-BR", "en"],
    [{ PAD_LANG: "", LANG: "pt_BR.UTF-8" }, "en-US", "pt-BR"],
    [{ LC_ALL: "pt_PT.UTF-8", LANG: "en_US.UTF-8" }, "en-US", "pt-BR"],
    [{ LC_MESSAGES: "en_GB", LANG: "pt_BR" }, "pt-BR", "en"],
    [{ LANG: "C" }, "pt-BR", "en"],
    [{ LANG: "POSIX" }, "pt-BR", "en"],
    [{ LANG: "fr_FR.UTF-8" }, "pt-BR", "en"],
    [{ PAD_LANG: "fr", LANG: "pt_BR.UTF-8" }, "en-US", "pt-BR"],
    [{}, "pt-BR", "pt-BR"],
    [{}, "de-DE", "en"],
  ];

  test("is PAD_LANG's, else the system's locale's, else English", () => {
    for (const [env, system, lang] of cases)
      expect([env, system, pickLang(env, () => system)]).toEqual([env, system, lang]);
  });
});

describe("an error worded from its code", () => {
  const pt = DICTIONARIES["pt-BR"];

  test("is the translation alone when the server says no more than the code", () => {
    const e = { code: "noteNotFound", message: ERROR_MESSAGES.noteNotFound };
    expect(wordError(pt, e)).toBe(ptBR.errors.noteNotFound);
  });

  test("is followed by the server's English when that says more", () => {
    expect(wordError(pt, { code: "invalidParam", message: "limit must be a number" })).toBe(
      `${ptBR.errors.invalidParam}: limit must be a number`,
    );
  });

  test("is the server's message in English, and for a code this build doesn't know", () => {
    const e = { code: "invalidParam", message: "limit must be a number" };
    expect(wordError(en, e)).toBe(e.message);
    expect(wordError(pt, { code: "fromTheFuture", message: "Something new" })).toBe(
      "Something new",
    );
    expect(wordError(pt, { message: "An older server's sentence" })).toBe(
      "An older server's sentence",
    );
  });
});

/** Every text that takes values, with its path; the dates, which rewrite theirs, apart. */
const texts = (value: unknown, path = ""): [string, (...args: string[]) => unknown][] =>
  typeof value === "function"
    ? [[path, value as (...args: string[]) => unknown]]
    : typeof value !== "object" || value === null || path === ".cli.date"
      ? []
      : Object.entries(value).flatMap(([key, v]) => texts(v, `${path}.${key}`));

describe("texts that take values", () => {
  test("say each value they are given, in every language", () => {
    for (const [lang, t] of Object.entries(DICTIONARIES)) {
      expect(texts(t).length).toBeGreaterThan(50);
      for (const [path, text] of texts(t)) {
        const values = Array.from({ length: text.length }, (_, i) => `«${i}»`);
        const said = text(...values);
        for (const value of values)
          expect([lang, path, said]).toEqual([lang, path, expect.stringContaining(value)]);
      }
    }
  });

  test("dates stay ISO in English, and are written as Portuguese writes them", () => {
    const iso = "2026-01-02T12:30:45.000Z";
    expect([en.cli.date.stamp(iso), en.cli.date.version(iso), en.cli.date.day(iso)]).toEqual([
      iso,
      iso,
      "2026-01-02",
    ]);
    expect(ptBR.cli.date.day(iso)).toBe("02/01/2026");
    expect(ptBR.cli.date.stamp(iso)).toMatch(/^0[123]\/01\/2026, \d{2}:\d{2}:45$/);
    expect(ptBR.cli.date.version(iso)).toBe(`${ptBR.cli.date.stamp(iso)} (${iso})`);
  });
});
