// The documentation the app serves about itself, as `GET /api/docs` answers it to every client.
// The pages are in src/modules/docs/server/manual/.
import type { Lang } from "@/shared/i18n/lang";

export const DOCS_LANGS = ["en", "pt-BR"] as const satisfies readonly Lang[];

export const isDocsLang = (text: string): text is Lang =>
  (DOCS_LANGS as readonly string[]).includes(text);

/** What a page is for, in the order they are listed. */
export const DOCS_GROUPS = ["features", "guides", "server", "reference", "components"] as const;
export type DocsGroup = (typeof DOCS_GROUPS)[number];

export type DocsEntry = {
  readonly name: string;
  readonly title: string;
  readonly summary: string;
  readonly group: DocsGroup;
};

export type DocsPage = DocsEntry & {
  readonly lang: Lang;
  /** Markdown: how to write it by hand (blocks, formulas, searches), or null when there is none. */
  readonly advanced: string | null;
  /** Whether the app has a control for it; without one, `app` only says so. */
  readonly controls: boolean;
  /** Markdown: how to do it with the app's controls, or a line saying there is no control yet. For `server`, the steps to run one. */
  readonly app: string;
};

const HEADINGS: Record<Lang, { app: string; advanced: string }> = {
  en: { app: "In the app", advanced: "Advanced: writing it by hand" },
  "pt-BR": { app: "No aplicativo", advanced: "Avançado: escrevendo à mão" },
};

/**
 * A page as one markdown text, the advanced part first: agents and terminals write by hand. A page
 * about running a server is done outside the app, so it has no part to name.
 */
export const formatDocsPage = ({ title, summary, group, advanced, app, lang }: DocsPage) =>
  [
    `# ${title}`,
    summary,
    ...(advanced ? [`# ${HEADINGS[lang].advanced}`, advanced] : []),
    ...(group === "server" ? [] : [`# ${HEADINGS[lang].app}`]),
    app,
  ].join("\n\n");
