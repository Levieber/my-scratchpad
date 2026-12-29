// Writes what a person can set, from the list in src/config/settings.ts, where they read it: the
// documentation's settings page in both languages, which has to be whole on GitHub too, and
// `.env.example`. Run it with `bun run build:settings` after changing the list.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PARTS, type Setting, SETTINGS } from "@/config/settings";
import { formatBytes } from "@/shared/domain/format-bytes";
import type { Lang } from "@/shared/i18n";

const REPO = join(import.meta.dir, "..");

const WORDS: Record<Lang, { default: string; secret: string }> = {
  en: { default: "Default", secret: "Keep it secret." },
  "pt-BR": { default: "Padrão", secret: "Guarde em segredo." },
};

const settingsOf = (part: (typeof PARTS)[number]) =>
  Object.entries<Setting>(SETTINGS).flatMap(([name, setting]) =>
    setting.part === part ? [{ name, ...setting }] : [],
  );
type Listed = ReturnType<typeof settingsOf>[number];

const line = ({ name, what, secret, default: fallback }: Listed, lang: Lang) => {
  const words = WORDS[lang];
  const size = name.endsWith("_BYTES") ? ` (${formatBytes(Number(fallback))})` : "";
  return [
    `- \`${name}\`: ${what[lang]}`,
    ...(secret ? [words.secret] : []),
    ...(fallback === undefined ? [] : [`${words.default}: \`${fallback}\`${size}.`]),
  ].join(" ");
};

/** `page` with its lists of settings, one for each part in order, as the list says them. */
const withLists = (page: string, lang: Lang) => {
  const parts = [...PARTS];
  const filled = page.replace(/^(?:- `\w+`.*\n)+/gm, (list) => {
    const part = parts.shift();
    return part
      ? settingsOf(part)
          .map((s) => `${line(s, lang)}\n`)
          .join("")
      : list;
  });
  if (parts.length) throw new Error(`The page in ${lang} has no list for: ${parts.join(", ")}`);
  return filled;
};

/** `text` in comment lines of at most 100 characters. */
const comment = (text: string) =>
  text
    .split(" ")
    .reduce<string[]>((lines, word) => {
      const last = lines.at(-1);
      return last === undefined || `${last} ${word}`.length > 100
        ? [...lines, `# ${word}`]
        : [...lines.slice(0, -1), `${last} ${word}`];
    }, [])
    .join("\n");

// Those of a deploy are set in the terminal that runs it, which reads no file of the checkout's.
const example = () =>
  [
    comment(
      "What can be set for a server and for the clients, with its default or an example. Copy the lines you need to `.env` and take out the `#`. Written by `bun run build:settings` from src/config/settings.ts.",
    ),
    ...PARTS.filter((part) => part !== "deploy")
      .flatMap(settingsOf)
      .map((s) => `${comment(s.what.en)}\n# ${s.name}=${s.example ?? s.default ?? ""}`),
  ].join("\n\n") + "\n";

const PAGES: Record<Lang, string> = {
  en: "src/modules/docs/server/manual/en/settings.md",
  "pt-BR": "src/modules/docs/server/manual/pt-BR/settings.md",
};

/** Each file and what it should hold. */
export const settingsFiles = (): Record<string, string> => ({
  ".env.example": example(),
  ...Object.fromEntries(
    (Object.keys(PAGES) as Lang[]).map((lang) => [
      PAGES[lang],
      withLists(readFileSync(join(REPO, PAGES[lang]), "utf8"), lang),
    ]),
  ),
});

if (import.meta.main)
  for (const [path, text] of Object.entries(settingsFiles())) writeFileSync(join(REPO, path), text);
