// The language the PWA reads in: the browser's, unless one was chosen in Settings. Resolved once,
// as the app loads, so anything may hold a text in a constant; choosing another reloads the page.
import { DICTIONARIES, type Lang } from "@/shared/i18n";

const KEY = "pad-lang";

const langOf = (tag: string): Lang | undefined =>
  /^pt\b/i.test(tag) ? "pt-BR" : /^en\b/i.test(tag) ? "en" : undefined;

/**
 * The language to show, and the locale dates and numbers are written in: the browser's own for
 * that language (so an English browser set to en-GB keeps its dates), else the language's.
 */
export function resolveLanguage(chosen: Lang | "", browser: readonly string[]) {
  const lang = chosen || browser.map(langOf).find((l) => l !== undefined) || "en";
  return { lang, locale: browser.find((tag) => langOf(tag) === lang) ?? lang };
}

// A per-device convenience like the theme: storage failing (private mode) means the browser's.
const stored = (): Lang | "" => {
  try {
    const v = localStorage.getItem(KEY);
    return v && Object.hasOwn(DICTIONARIES, v) ? (v as Lang) : "";
  } catch {
    return "";
  }
};

/** The language chosen on this device; empty for the browser's. */
export const chosenLang = stored();

export const { lang, locale } = resolveLanguage(chosenLang, globalThis.navigator?.languages ?? []);

export const dictionary = DICTIONARIES[lang];

/** The PWA's own texts, in the language shown. */
export const t = dictionary.web;

export function chooseLanguage(next: Lang | "") {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    return;
  }
  location.reload();
}
