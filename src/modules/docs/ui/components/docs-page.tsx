import { ArrowLeftIcon, BracesIcon, FileTextIcon, FlaskConicalIcon } from "lucide-react";
import { type ReactNode, useDeferredValue, useState } from "react";

import { PageNav } from "@/app/ui/components/rail/page-nav";
import { openDoc, useRouterValue } from "@/app/ui/hooks/route.hook";
import { DOCS_GROUPS } from "@/modules/docs/domain/docs";
import { DocsArticle } from "@/modules/docs/ui/components/docs-article";
import { DocsEntries, DocsEntryCard } from "@/modules/docs/ui/components/docs-entries";
import { DocsPlayground } from "@/modules/docs/ui/components/docs-playground";
import { useDocs, useDocsPage } from "@/modules/docs/ui/hooks/docs.hook";
import { docsPath, PLAYGROUND } from "@/shared/domain/pages";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailItem } from "@/shared/ui/components/frame/rail-item";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";

// Written by the server from its routes: a file to read or generate a client from, not a page.
const API = "/openapi.json";

/** The documentation: every page by what it is for, one page read, or what a search finds. */
export function DocsPage() {
  const doc = useRouterValue((s) => s.route.doc);
  const [typed, setTyped] = useState("");
  const q = useDeferredValue(typed.trim());
  const found = useDocs(q);
  const open = (name: string) => {
    setTyped("");
    openDoc(name);
  };
  const search = (
    <PageToolbar aria-label={t.common.search}>
      <Input
        type="search"
        aria-label={t.docs.search}
        placeholder={t.docs.search}
        className="max-w-xl"
        value={typed}
        onValueChange={setTyped}
      />
    </PageToolbar>
  );
  if (doc === PLAYGROUND) return <DocsPlayground />;
  if (doc && !q) return <Reading key={doc} name={doc} toolbar={search} onOpen={open} />;
  return (
    <Page
      width="wide"
      header={<PageHeader title={t.docs.title} leading={<PageNav />} />}
      toolbar={search}
      className="gap-6"
    >
      {!found ? (
        <Loading shape="rows" />
      ) : found.length === 0 ? (
        <ListMessage>{t.docs.noResults}</ListMessage>
      ) : q ? (
        // The best match first, whatever it is for.
        <DocsEntries entries={found} onOpen={open} />
      ) : (
        DOCS_GROUPS.map((group) => (
          <PageSection key={group} title={t.docs.groups[group]}>
            <DocsEntries entries={found.filter((page) => page.group === group)} onOpen={open}>
              {group === "reference" && (
                <>
                  <DocsEntryCard
                    href={docsPath(PLAYGROUND)}
                    title={t.docs.playground.title}
                    summary={t.docs.playground.summary}
                    onOpen={() => open(PLAYGROUND)}
                  />
                  <DocsEntryCard href={API} title={t.docs.api} summary={t.docs.apiSummary} />
                </>
              )}
            </DocsEntries>
          </PageSection>
        ))
      )}
    </Page>
  );
}

/** One page, beside the list of them where there is room. */
function Reading({
  name,
  toolbar,
  onOpen,
}: {
  name: string;
  toolbar: ReactNode;
  onOpen: (name: string) => void;
}) {
  const page = useDocsPage(name);
  const all = useDocs("");
  return (
    <Page
      width="wide"
      header={
        <PageHeader
          title={page?.title ?? t.docs.title}
          leading={
            <div className="flex flex-none items-center gap-1">
              <RailToggle />
              <IconButton label={t.docs.all} onClick={() => openDoc(null)}>
                <ArrowLeftIcon />
              </IconButton>
            </div>
          }
        />
      }
      toolbar={toolbar}
      keepPlace={`docs:${name}`}
      className="@container"
    >
      <div className="flex items-start gap-6">
        {all && (
          <nav aria-label={t.docs.pages} className="hidden w-56 flex-none flex-col gap-4 @4xl:flex">
            {DOCS_GROUPS.map((group) => (
              <div key={group} className="flex flex-col gap-0.5">
                <SectionLabel className="px-2 pb-1">{t.docs.groups[group]}</SectionLabel>
                {all
                  .filter((entry) => entry.group === group)
                  .map((entry) => (
                    <RailItem
                      key={entry.name}
                      href={docsPath(entry.name)}
                      icon={<FileTextIcon />}
                      current={entry.name === name}
                      onNavigate={() => onOpen(entry.name)}
                    >
                      {entry.title}
                    </RailItem>
                  ))}
                {group === "reference" && (
                  <>
                    <RailItem
                      href={docsPath(PLAYGROUND)}
                      icon={<FlaskConicalIcon />}
                      onNavigate={() => onOpen(PLAYGROUND)}
                    >
                      {t.docs.playground.title}
                    </RailItem>
                    <RailItem href={API} target="_blank" icon={<BracesIcon />}>
                      {t.docs.api}
                    </RailItem>
                  </>
                )}
              </div>
            ))}
          </nav>
        )}
        <div className="min-w-0 max-w-7xl flex-1">
          {page === undefined ? (
            <Loading shape="rows" />
          ) : page === null ? (
            <ListMessage>{t.docs.missing}</ListMessage>
          ) : (
            <DocsArticle page={page} />
          )}
        </div>
      </div>
    </Page>
  );
}
