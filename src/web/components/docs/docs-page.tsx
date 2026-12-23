import { ArrowLeftIcon, FileTextIcon } from "lucide-react";
import { type MouseEvent, useDeferredValue, useState } from "react";

import { DOCS_GROUPS, type DocsEntry } from "@/shared/docs";
import { docsPath } from "@/shared/pages";
import { DocsArticle } from "@/web/components/docs/docs-article";
import { ClickableCard, CoverButton } from "@/web/components/shell/clickable-card";
import { IconButton } from "@/web/components/shell/icon-button";
import { ListMessage } from "@/web/components/shell/list-message";
import { Loading } from "@/web/components/shell/loading";
import { Page, PageHeader, PageSection, PageToolbar } from "@/web/components/shell/page";
import { RailItem } from "@/web/components/shell/rail-item";
import { SectionLabel } from "@/web/components/shell/section-label";
import { Input } from "@/web/components/shell/text-input";
import { RailToggle } from "@/web/components/shell/workspace-rail";
import { PageNav } from "@/web/components/workspace/page-nav";
import { useDocs, useDocsPage } from "@/web/hooks/docs.hook";
import { openDoc, useRouterState } from "@/web/hooks/route.hook";
import { useWide } from "@/web/hooks/wide.hook";
import { t } from "@/web/lib/lang";
import { opensElsewhere } from "@/web/lib/routes";

/** The documentation: every page by what it is for, one page read, or what a search finds. */
export function DocsPage() {
  const { doc } = useRouterState().route;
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
        <Entries entries={found} onOpen={open} />
      ) : (
        DOCS_GROUPS.map((group) => (
          <PageSection key={group} title={t.docs.groups[group]}>
            <Entries entries={found.filter((page) => page.group === group)} onOpen={open} />
          </PageSection>
        ))
      )}
    </Page>
  );
}

function Entries({
  entries,
  onOpen,
}: {
  entries: readonly DocsEntry[];
  onOpen: (name: string) => void;
}) {
  const follow = (name: string) => (event: MouseEvent) => {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    onOpen(name);
  };
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-2">
      {entries.map(({ name, title, summary }) => (
        <ClickableCard key={name} render={<li />} className="gap-1 p-3.5 max-wide:p-3">
          <CoverButton
            className="flex-none text-sm"
            render={
              <a href={docsPath(name)} onClick={follow(name)}>
                {title}
              </a>
            }
          />
          <p className="line-clamp-3 text-caption wrap-anywhere text-muted-foreground">
            {summary.replaceAll("`", "")}
          </p>
        </ClickableCard>
      ))}
    </ul>
  );
}

/** One page, beside the list of them where there is room. */
function Reading({
  name,
  toolbar,
  onOpen,
}: {
  name: string;
  toolbar: React.ReactNode;
  onOpen: (name: string) => void;
}) {
  const page = useDocsPage(name);
  const all = useDocs("");
  const wide = useWide();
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
    >
      <div className="flex items-start gap-6">
        {wide && all && (
          <nav aria-label={t.docs.pages} className="flex w-56 flex-none flex-col gap-4">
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
              </div>
            ))}
          </nav>
        )}
        <div className="min-w-0 max-w-240 flex-1">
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
