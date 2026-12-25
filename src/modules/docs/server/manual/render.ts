// A documentation page from its markdown file: what the code knows (`<<component:pad-view>>`, a
// button's name as `<<ui:notes.pin>>`) is filled in from the code, so a page can't disagree with it.
import type { DocsPage } from "@/modules/docs/domain/docs";
import { TRASH_DAYS } from "@/modules/notes/domain/trash";
import { LAYOUT_KEYS } from "@/modules/views/domain/layouts";
import { DICTIONARIES, type Lang } from "@/shared/i18n";

import {
  componentList,
  componentReference,
  componentRules,
  componentSummary,
  functionList,
  operatorList,
  tagList,
} from "./registries";
import { DEFAULT_SETTINGS, type DocsSettings } from "./settings";

/** Between a page's part for the app and its part for writing by hand. */
const ADVANCED = "<!-- advanced -->";

const NO_CONTROL: Record<Lang, string> = {
  en: "There is no control for this in the app yet: it is written by hand.",
  "pt-BR": "Ainda não há um controle para isto no aplicativo: é escrito à mão.",
};

/** A text of the app by its place in the PWA's dictionary: a control under its own name. */
const uiText = (path: string, lang: Lang) => {
  let at: unknown = DICTIONARIES[lang].web;
  for (const key of path.split("."))
    at = typeof at === "object" && at !== null ? (at as Record<string, unknown>)[key] : undefined;
  return typeof at === "string" ? `**${at}**` : undefined;
};

type Fill = (arg: string, lang: Lang, settings: DocsSettings) => string | undefined;

const FILLS: Record<string, Fill> = {
  ui: uiText,
  summary: componentSummary,
  component: componentReference,
  components: (_, lang) => componentList(lang),
  "component-rules": (_, lang) => componentRules(lang),
  operators: (_, lang) => operatorList(lang),
  "special-tags": (_, lang) => tagList(lang),
  functions: (_, lang) => functionList(lang),
  layouts: (_, lang) =>
    LAYOUT_KEYS.map((key) => `**${DICTIONARIES[lang].web.views.layouts[key]}**`).join(", "),
  "trash-days": () => String(TRASH_DAYS),
  setting: (name, _, settings) => settings[name],
};

/** `text` with each `<<name:arg>>` replaced by what the code, or this server's settings, say it is. */
export const fill = (text: string, lang: Lang, settings = DEFAULT_SETTINGS) =>
  text.replace(/<<([a-z-]+)(?::([^>]+))?>>/g, (whole, name: string, arg = "") => {
    const value = FILLS[name]?.(arg, lang, settings);
    if (value === undefined) throw new Error(`Nothing in the code is called ${whole}`);
    return value;
  });

/** A file's `key: value` lines between `---`, and the rest of it. */
export const readSource = (source: string) => {
  const text = source.replaceAll("\r\n", "\n");
  const [, head = "", body = ""] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? [];
  const fields = Object.fromEntries(
    head.split("\n").map((line) => {
      const at = line.indexOf(":");
      return [line.slice(0, at), line.slice(at + 1).trim()];
    }),
  ) as Record<string, string | undefined>;
  return { fields, body };
};

export const renderPage = (
  { name, group, lang }: Pick<DocsPage, "name" | "group" | "lang">,
  source: string,
  settings: DocsSettings,
): DocsPage => {
  const { fields, body } = readSource(source);
  const [app = "", advanced] = body
    .split(ADVANCED)
    .map((part) => fill(part, lang, settings).trim());
  return {
    name,
    group,
    lang,
    title: fill(fields["title"] ?? "", lang, settings),
    summary: fill(fields["summary"] ?? "", lang, settings),
    advanced: advanced || null,
    controls: app !== "",
    app: app || NO_CONTROL[lang],
  };
};
