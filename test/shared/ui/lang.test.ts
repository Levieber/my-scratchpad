import { describe, expect, test } from "bun:test";

import { resolveLanguage } from "@/shared/ui/helpers/lang";

describe("the PWA's language", () => {
  test("is the browser's first that there is a dictionary for, dates its way", () => {
    expect(resolveLanguage("", ["fr-FR", "pt-PT", "en-US"])).toEqual({
      lang: "pt-BR",
      locale: "pt-PT",
    });
    expect(resolveLanguage("", ["en-GB", "pt-BR"])).toEqual({ lang: "en", locale: "en-GB" });
  });

  test("is English when the browser has neither", () => {
    expect(resolveLanguage("", ["fr-FR"])).toEqual({ lang: "en", locale: "en" });
    expect(resolveLanguage("", [])).toEqual({ lang: "en", locale: "en" });
  });

  test("is the one chosen, over the browser's", () => {
    expect(resolveLanguage("en", ["pt-BR", "en-GB"])).toEqual({ lang: "en", locale: "en-GB" });
    expect(resolveLanguage("pt-BR", ["en-US"])).toEqual({ lang: "pt-BR", locale: "pt-BR" });
  });
});
