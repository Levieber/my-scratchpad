// The documentation pages, in the order they are listed. Each is one markdown file per language,
// imported as text so a compiled server carries them. test/modules/docs/server/manual.test.ts holds the
// languages to the same structure and the files to this list.
import {
  DOCS_GROUPS,
  type DocsEntry,
  type DocsGroup,
  type DocsPage,
} from "@/modules/docs/domain/docs";
import type { Lang } from "@/shared/i18n";

import accessTokensEn from "./en/access-tokens.md" with { type: "text" };
import backupsEn from "./en/backups.md" with { type: "text" };
import componentsEn from "./en/components.md" with { type: "text" };
import connectEn from "./en/connect-an-agent.md" with { type: "text" };
import filesAndBackupsBucketEn from "./en/files-and-backups-bucket.md" with { type: "text" };
import financesEn from "./en/finances.md" with { type: "text" };
import formulasEn from "./en/formulas.md" with { type: "text" };
import gettingStartedEn from "./en/getting-started.md" with { type: "text" };
import importingEn from "./en/importing.md" with { type: "text" };
import installAServerEn from "./en/install-a-server.md" with { type: "text" };
import installPadEn from "./en/install-pad.md" with { type: "text" };
import leakedSecretsEn from "./en/leaked-secrets.md" with { type: "text" };
import notesEn from "./en/notes.md" with { type: "text" };
import padChartEn from "./en/pad-chart.md" with { type: "text" };
import padFormEn from "./en/pad-form.md" with { type: "text" };
import padHistoryEn from "./en/pad-history.md" with { type: "text" };
import padInputEn from "./en/pad-input.md" with { type: "text" };
import padProgressEn from "./en/pad-progress.md" with { type: "text" };
import padRowEn from "./en/pad-row.md" with { type: "text" };
import padStatEn from "./en/pad-stat.md" with { type: "text" };
import padTotalEn from "./en/pad-total.md" with { type: "text" };
import padViewEn from "./en/pad-view.md" with { type: "text" };
import pagesEn from "./en/pages.md" with { type: "text" };
import propertiesEn from "./en/properties.md" with { type: "text" };
import railwayAndCloudflareEn from "./en/railway-and-cloudflare.md" with { type: "text" };
import readingListEn from "./en/reading-list.md" with { type: "text" };
import searchEn from "./en/search.md" with { type: "text" };
import serverSignInEn from "./en/server-sign-in.md" with { type: "text" };
import settingsEn from "./en/settings.md" with { type: "text" };
import sharingEn from "./en/sharing.md" with { type: "text" };
import specialTagsEn from "./en/special-tags.md" with { type: "text" };
import tasksEn from "./en/tasks.md" with { type: "text" };
import templatesEn from "./en/templates.md" with { type: "text" };
import updateAServerEn from "./en/update-a-server.md" with { type: "text" };
import viewsEn from "./en/views.md" with { type: "text" };
import workingWithAgentsEn from "./en/working-with-agents.md" with { type: "text" };
import accessTokensPt from "./pt-BR/access-tokens.md" with { type: "text" };
import backupsPt from "./pt-BR/backups.md" with { type: "text" };
import componentsPt from "./pt-BR/components.md" with { type: "text" };
import connectPt from "./pt-BR/connect-an-agent.md" with { type: "text" };
import filesAndBackupsBucketPt from "./pt-BR/files-and-backups-bucket.md" with { type: "text" };
import financesPt from "./pt-BR/finances.md" with { type: "text" };
import formulasPt from "./pt-BR/formulas.md" with { type: "text" };
import gettingStartedPt from "./pt-BR/getting-started.md" with { type: "text" };
import importingPt from "./pt-BR/importing.md" with { type: "text" };
import installAServerPt from "./pt-BR/install-a-server.md" with { type: "text" };
import installPadPt from "./pt-BR/install-pad.md" with { type: "text" };
import leakedSecretsPt from "./pt-BR/leaked-secrets.md" with { type: "text" };
import notesPt from "./pt-BR/notes.md" with { type: "text" };
import padChartPt from "./pt-BR/pad-chart.md" with { type: "text" };
import padFormPt from "./pt-BR/pad-form.md" with { type: "text" };
import padHistoryPt from "./pt-BR/pad-history.md" with { type: "text" };
import padInputPt from "./pt-BR/pad-input.md" with { type: "text" };
import padProgressPt from "./pt-BR/pad-progress.md" with { type: "text" };
import padRowPt from "./pt-BR/pad-row.md" with { type: "text" };
import padStatPt from "./pt-BR/pad-stat.md" with { type: "text" };
import padTotalPt from "./pt-BR/pad-total.md" with { type: "text" };
import padViewPt from "./pt-BR/pad-view.md" with { type: "text" };
import pagesPt from "./pt-BR/pages.md" with { type: "text" };
import propertiesPt from "./pt-BR/properties.md" with { type: "text" };
import railwayAndCloudflarePt from "./pt-BR/railway-and-cloudflare.md" with { type: "text" };
import readingListPt from "./pt-BR/reading-list.md" with { type: "text" };
import searchPt from "./pt-BR/search.md" with { type: "text" };
import serverSignInPt from "./pt-BR/server-sign-in.md" with { type: "text" };
import settingsPt from "./pt-BR/settings.md" with { type: "text" };
import sharingPt from "./pt-BR/sharing.md" with { type: "text" };
import specialTagsPt from "./pt-BR/special-tags.md" with { type: "text" };
import tasksPt from "./pt-BR/tasks.md" with { type: "text" };
import templatesPt from "./pt-BR/templates.md" with { type: "text" };
import updateAServerPt from "./pt-BR/update-a-server.md" with { type: "text" };
import viewsPt from "./pt-BR/views.md" with { type: "text" };
import workingWithAgentsPt from "./pt-BR/working-with-agents.md" with { type: "text" };
import { renderPage } from "./render";
import { DEFAULT_SETTINGS } from "./settings";

const SOURCES: Record<DocsGroup, Record<string, Record<Lang, string>>> = {
  features: {
    "getting-started": { en: gettingStartedEn, "pt-BR": gettingStartedPt },
    notes: { en: notesEn, "pt-BR": notesPt },
    pages: { en: pagesEn, "pt-BR": pagesPt },
    properties: { en: propertiesEn, "pt-BR": propertiesPt },
    search: { en: searchEn, "pt-BR": searchPt },
    views: { en: viewsEn, "pt-BR": viewsPt },
    templates: { en: templatesEn, "pt-BR": templatesPt },
    formulas: { en: formulasEn, "pt-BR": formulasPt },
    sharing: { en: sharingEn, "pt-BR": sharingPt },
  },
  guides: {
    tasks: { en: tasksEn, "pt-BR": tasksPt },
    "reading-list": { en: readingListEn, "pt-BR": readingListPt },
    finances: { en: financesEn, "pt-BR": financesPt },
    "working-with-agents": { en: workingWithAgentsEn, "pt-BR": workingWithAgentsPt },
    importing: { en: importingEn, "pt-BR": importingPt },
    "install-pad": { en: installPadEn, "pt-BR": installPadPt },
    "connect-an-agent": { en: connectEn, "pt-BR": connectPt },
    "access-tokens": { en: accessTokensEn, "pt-BR": accessTokensPt },
  },
  server: {
    "install-a-server": { en: installAServerEn, "pt-BR": installAServerPt },
    "files-and-backups-bucket": { en: filesAndBackupsBucketEn, "pt-BR": filesAndBackupsBucketPt },
    backups: { en: backupsEn, "pt-BR": backupsPt },
    "server-sign-in": { en: serverSignInEn, "pt-BR": serverSignInPt },
    "leaked-secrets": { en: leakedSecretsEn, "pt-BR": leakedSecretsPt },
    "railway-and-cloudflare": { en: railwayAndCloudflareEn, "pt-BR": railwayAndCloudflarePt },
    settings: { en: settingsEn, "pt-BR": settingsPt },
    "update-a-server": { en: updateAServerEn, "pt-BR": updateAServerPt },
  },
  reference: {
    "special-tags": { en: specialTagsEn, "pt-BR": specialTagsPt },
    components: { en: componentsEn, "pt-BR": componentsPt },
  },
  components: {
    "pad-view": { en: padViewEn, "pt-BR": padViewPt },
    "pad-stat": { en: padStatEn, "pt-BR": padStatPt },
    "pad-total": { en: padTotalEn, "pt-BR": padTotalPt },
    "pad-progress": { en: padProgressEn, "pt-BR": padProgressPt },
    "pad-history": { en: padHistoryEn, "pt-BR": padHistoryPt },
    "pad-chart": { en: padChartEn, "pt-BR": padChartPt },
    "pad-form": { en: padFormEn, "pt-BR": padFormPt },
    "pad-input": { en: padInputEn, "pt-BR": padInputPt },
    "pad-row": { en: padRowEn, "pt-BR": padRowPt },
  },
};

const rendered = new Map<string, readonly DocsPage[]>();

/** Every page in `lang`, rendered once for each `settings`: the rest of a page is the build's. */
export const docsPages = (lang: Lang, settings = DEFAULT_SETTINGS) => {
  const key = JSON.stringify([lang, settings]);
  const pages =
    rendered.get(key) ??
    DOCS_GROUPS.flatMap((group) =>
      Object.entries(SOURCES[group]).map(([name, source]) =>
        renderPage({ name, group, lang }, source[lang], settings),
      ),
    );
  rendered.set(key, pages);
  return pages;
};

export const docsPage = (name: string, lang: Lang, settings = DEFAULT_SETTINGS) =>
  docsPages(lang, settings).find((page) => page.name === name);

/** Without case or accents, so "formulario" finds "Formulário". */
const folded = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The pages holding every word of `q`, those with them nearer the top (title, summary, text) first. */
export const searchDocs = (q: string, lang: Lang, settings = DEFAULT_SETTINGS): DocsEntry[] => {
  const words = folded(q).split(/\s+/).filter(Boolean);
  const depthOf = ({ name, title, summary, app, advanced }: DocsPage) => {
    const parts = [`${name} ${title}`, summary, `${app} ${advanced ?? ""}`].map(folded);
    const depths = words.map((word) => parts.findIndex((part) => part.includes(word)));
    return depths.includes(-1) ? null : Math.max(0, ...depths);
  };
  return docsPages(lang, settings)
    .flatMap((page) => {
      const depth = depthOf(page);
      return depth === null ? [] : [{ page, depth }];
    })
    .toSorted((a, b) => a.depth - b.depth)
    .map(({ page: { name, title, summary, group } }) => ({ name, title, summary, group }));
};
