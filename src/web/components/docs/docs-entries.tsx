import type { MouseEvent, ReactNode } from "react";

import type { DocsEntry } from "@/shared/docs";
import { docsPath } from "@/shared/pages";
import { ClickableCard, CoverButton } from "@/web/components/shell/clickable-card";
import { opensElsewhere } from "@/web/lib/routes";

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
  const follow = (name: string) => (event: MouseEvent) => {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    onOpen(name);
  };
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-2">
      {entries.map(({ name, title, summary }) => (
        <DocsEntryCard
          key={name}
          href={docsPath(name)}
          title={title}
          summary={summary}
          onClick={follow(name)}
        />
      ))}
      {children}
    </ul>
  );
}

/** What a page or a file is about, all of it a link there. */
export function DocsEntryCard({
  href,
  title,
  summary,
  newTab = false,
  onClick,
}: {
  href: string;
  title: string;
  summary: string;
  newTab?: boolean;
  onClick?: (event: MouseEvent) => void;
}) {
  return (
    <ClickableCard render={<li />} className="gap-1 p-3.5 max-wide:p-3">
      <CoverButton
        className="flex-none text-sm"
        render={
          <a
            href={href}
            onClick={onClick}
            {...(newTab && { target: "_blank", rel: "noopener noreferrer" })}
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
