import { describe, expect, test } from "bun:test";

import { MAX_PINS } from "@/modules/notes/domain/pins";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/domain/errors";
import { prefixed, ruled, RULES, sayRule, USER_RULES, type UserRule } from "@/shared/domain/rules";
import { DICTIONARIES, en, ptBR, wordError, wordImportFailure } from "@/shared/i18n";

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
  "transfer.failedItem": ["note", 2],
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
      "settings.redirectPlaceholder",
      "home.spaces",
      "notes.space",
      "notes.spaceLabel",
      "views.layout",
      "views.layoutIs",
      "groups.checklist",
      "groups.columnsExample",
      "groups.tagsExample",
      "properties.whenExample",
      "history.diff",
      "shell.emptySearch",
      "editor.item",
      "query.via",
      "backups.count",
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

  test("never has the server's English after it, whatever the code or the rule", () => {
    const message = "English that says more";
    for (const code of ERROR_CODES.filter((c) => c !== "invalidFormula"))
      for (const rule of [undefined, ...Object.keys(RULES)])
        expect(wordError(ptBR, { code, message, rule })).not.toContain(message);
  });

  test("is the code's when only a request written by hand can break the rule", () => {
    const e = { code: "invalidBody", ...ruled("tokenAuthor") };
    expect(wordError(ptBR, e)).toBe(ptBR.errors.invalidBody);
  });

  test("stays whole in English for a formula, which is written by hand", () => {
    const said = prefixed("most", prefixed("fees", ruled("formulaNumber")));
    expect(wordError(ptBR, { code: "invalidFormula", ...said })).toBe(
      "most: fees: This needs a number",
    );
    const lost = prefixed("rent", ruled("noteUntitled", "Rent"));
    expect(wordError(ptBR, { code: "invalidFormula", ...lost })).toBe(lost.message);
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

  test("translates auth credential rules without English leakage", () => {
    const userErr = { code: "invalidBody", ...ruled("usernameFormat") };
    const passErr = { code: "invalidBody", ...ruled("passwordLength") };
    expect(wordError(ptBR, userErr)).toBe(ptBR.rules.usernameFormat());
    expect(wordError(ptBR, passErr)).toBe(ptBR.rules.passwordLength());
    expect(wordError(ptBR, userErr)).not.toContain("username must");
    expect(wordError(ptBR, passErr)).not.toContain("password must");
  });
});

describe("an import's failures", () => {
  const pin = { item: "pin abc", part: "pin", id: "abc", error: "pinLimit" } as const;
  const full = { ...pin, ...ruled("pinsFull") };

  const words = (...of: Parameters<typeof wordImportFailure>) => wordImportFailure(...of).text;

  test("in English are the server's own words", () => {
    expect(words(en, full)).toBe(`pin abc: At most ${MAX_PINS} notes can be pinned`);
  });

  test("name the item and word its rule, with no English left", () => {
    const note = { item: "note 3", part: "note", position: 3, error: "invalidImport" } as const;
    expect(words(ptBR, { ...note, ...ruled("noteEmpty") })).toBe(
      "nota 3: precisa de um corpo ou um título",
    );
    const parent = { item: "parent of abc", part: "parent", id: "abc" } as const;
    expect(
      words(ptBR, {
        ...parent,
        error: "invalidParent",
        ...ruled("parentMissing", "xyz"),
      }),
    ).toBe("página acima de abc: Nenhuma nota tem o id xyz");
    expect(words(ptBR, full)).toBe(
      `fixação abc: o limite de ${MAX_PINS} notas fixadas foi atingido`,
    );
  });

  test("only a file written by hand can have stay whole in English, naming the field", () => {
    const note = { item: "note 3", part: "note", position: 3, error: "invalidImport" } as const;
    expect(wordImportFailure(ptBR, { ...note, ...ruled("tags") })).toEqual({
      text: "note 3: tags must be an array of strings",
      lang: "en",
    });
  });

  test("of a part this build doesn't know stay as they came", () => {
    expect(words(ptBR, { ...full, part: "space" as "note" })).toBe(`pin abc: ${full.message}`);
  });

  test("from a server that sends only item and message stay as they came", () => {
    expect(words(ptBR, { item: "note 1", message: "not a note object" })).toBe(
      "note 1: not a note object",
    );
  });

  test("every rule says all it is given, in each language", () => {
    for (const rules of [en.rules, ptBR.rules])
      for (const [name, say] of Object.entries(USER_RULES)) {
        const params = Array.from({ length: say.length }, (_, i) => `«${i}»`);
        const said = sayRule(rules, name as UserRule, params);
        for (const param of params)
          expect([name, said]).toEqual([name, expect.stringContaining(param)]);
      }
  });

  test("every rule is translated", () => {
    const said = (rules: typeof USER_RULES) =>
      Object.keys(USER_RULES).map((name) => sayRule(rules, name as UserRule, ["1", "2"]));
    const english = said(en.rules);
    expect(said(ptBR.rules).filter((text, i) => text === english[i])).toEqual([]);
  });
});
