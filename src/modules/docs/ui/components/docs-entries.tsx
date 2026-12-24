import type { MouseEvent, ReactNode } from "react";

import { opensElsewhere } from "@/app/ui/helpers/routes";
import type { DocsEntry } from "@/modules/docs/domain/docs";
import { docsPath } from "@/shared/domain/pages";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";

/** Pages to open, a card each, then any other card given. */
export function DocsEntries({
  entries,
  onOpen,
  children,
}: {
  entries: readonly DocsEntry[];
  onOpen: (name: string) => void;
  children?: ReactNode;
}) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-2">
      {entries.map(({ name, title, summary }) => (
        <DocsEntryCard
          key={name}
          href={docsPath(name)}
          title={title}
          summary={summary}
          onOpen={() => onOpen(name)}
        />
      ))}
      {children}
    </ul>
  );
}

/** What a page is about, all of it a link there; without `onOpen`, to a file in a new tab. */
export function DocsEntryCard({
  href,
  title,
  summary,
  onOpen,
}: {
  href: string;
  title: string;
  summary: string;
  onOpen?: () => void;
}) {
  const follow = (event: MouseEvent) => {
    if (!onOpen || opensElsewhere(event)) return;
    event.preventDefault();
    onOpen();
  };
  return (
    <ClickableCard render={<li />} className="gap-1 p-3.5 max-wide:p-3">
      <CoverButton
        className="flex-none text-sm"
        render={
          <a
            href={href}
            onClick={follow}
            {...(!onOpen && { target: "_blank", rel: "noopener noreferrer" })}
          >
            {title}
          </a>
        }
      />
      <p className="line-clamp-3 text-caption wrap-anywhere text-muted-foreground">
        {summary.replaceAll("`", "")}
      </p>
    </ClickableCard>
  );
}
