import type { StarterName, StarterText } from "@/modules/docs/domain/onboarding";
// The "Getting Started" notes a new account begins with. Each is one markdown file per language,
// imported as text so a compiled server carries them, its controls named as the documentation's are.
import { fill } from "@/modules/docs/server/manual/render";
import type { Lang } from "@/shared/i18n";
import { readFrontmatter } from "@/shared/server/yaml";

import boardEn from "./en/board.md" with { type: "text" };
import linksEn from "./en/links.md" with { type: "text" };
import spaceEn from "./en/space.md" with { type: "text" };
import tagsEn from "./en/tags.md" with { type: "text" };
import welcomeEn from "./en/welcome.md" with { type: "text" };
import boardPt from "./pt-BR/board.md" with { type: "text" };
import linksPt from "./pt-BR/links.md" with { type: "text" };
import spacePt from "./pt-BR/space.md" with { type: "text" };
import tagsPt from "./pt-BR/tags.md" with { type: "text" };
import welcomePt from "./pt-BR/welcome.md" with { type: "text" };

type Source = Record<Lang, string> & { under?: StarterName };

/** Each after the page it is under. */
const SOURCES: Record<StarterName, Source> = {
  space: { en: spaceEn, "pt-BR": spacePt },
  welcome: { en: welcomeEn, "pt-BR": welcomePt, under: "space" },
  links: { en: linksEn, "pt-BR": linksPt, under: "welcome" },
  tags: { en: tagsEn, "pt-BR": tagsPt, under: "space" },
  board: { en: boardEn, "pt-BR": boardPt, under: "space" },
};

export const starterNotes = (lang: Lang): StarterText[] =>
  (Object.entries(SOURCES) as [StarterName, Source][]).map(([name, { under, ...text }]) => {
    const { fields, body } = readFrontmatter(text[lang]);
    return {
      name,
      title: fields["title"] ?? "",
      tags: fields["tags"]?.split(", ") ?? [],
      body: fill(body, lang).trim(),
      ...(under && { under }),
    };
  });
