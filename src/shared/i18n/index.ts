// The texts of each language and what picks and fills them. Pure: who has an environment passes it.
import { ERROR_MESSAGES } from "@/shared/errors";

import { type Dictionary, en } from "./en";
import { ptBR } from "./pt-BR";
import type { Lang, Plural, Text } from "./text";

export { type Dictionary, en, type Lang, type Plural, ptBR, type Text };

export const DICTIONARIES: Record<Lang, Dictionary> = { en, "pt-BR": ptBR };

/** A locale as `pt_BR.UTF-8` or `pt-PT`; null when it names no language pad has. */
const langOf = (locale: string): Lang | null => {
  const language = locale.split(/[-_.@]/)[0]!.toLowerCase();
  if (language === "pt") return "pt-BR";
  return language === "en" || language === "c" || language === "posix" ? "en" : null;
};

/**
 * PAD_LANG's language, else the system locale's (the POSIX variables, in their order; `system`,
 * what the runtime resolved, where none is set), else English. A PAD_LANG pad has no texts for
 * counts as unset.
 */
export const pickLang = (env: Record<string, string | undefined>, system: () => string): Lang =>
  langOf(env["PAD_LANG"] ?? "") ??
  langOf(env["LC_ALL"] || env["LC_MESSAGES"] || env["LANG"] || system()) ??
  "en";

// Built once a language: a list asks for them on every row.
const built = <T>(make: (lang: Lang) => T) => {
  const made = new Map<Lang, T>();
  return (lang: Lang) => {
    const one = made.get(lang) ?? make(lang);
    made.set(lang, one);
    return one;
  };
};
const numbers = built((lang) => new Intl.NumberFormat(lang));
const rules = built((lang) => new Intl.PluralRules(lang));

export const number = (t: Dictionary, n: number) => numbers(t.lang).format(n);

export const plural = (t: Dictionary, forms: Plural, n: number) =>
  (forms[rules(t.lang).select(n)] ?? forms.other).replace("{n}", number(t, n));

/**
 * An error of the API in `t`'s language, worded from its code; a message saying more than the
 * code's own follows in English. A code this build doesn't know keeps the server's message.
 */
export const wordError = (t: Dictionary, e: { code?: string | undefined; message: string }) => {
  const known = e.code !== undefined && Object.hasOwn(ERROR_MESSAGES, e.code);
  if (t.lang === "en" || !known) return e.message;
  const code = e.code as keyof typeof ERROR_MESSAGES;
  const said = t.errors[code];
  return !e.message || e.message === ERROR_MESSAGES[code] ? said : `${said}: ${e.message}`;
};

/** An error that isn't worded until it is shown; its `message` is the English. */
export class Told extends Error {
  constructor(
    readonly text: Text,
    options?: ErrorOptions,
  ) {
    super(text(en), options);
  }
}

/** An error as `t`'s language says it: one worded later, else the API's by its code. */
export const sayError = (
  t: Dictionary,
  e: { code?: string | undefined; message: string; text?: Text | undefined },
) => (e.text ? e.text(t) : wordError(t, e));

/** Why something failed, in `t`'s language where the reason is pad's own. */
export const whyOf = (e: unknown, t: Dictionary) =>
  e instanceof Told ? e.text(t) : e instanceof Error ? e.message : String(e);
