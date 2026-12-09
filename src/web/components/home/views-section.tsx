import { ListIcon, SearchIcon } from "lucide-react";

import { isLayout } from "@/shared/layouts";
import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { LinkButton } from "@/web/components/shell/button";
import { PageSection } from "@/web/components/shell/page";
import { useViews } from "@/web/hooks/notes.hook";
import { useShowNotes } from "@/web/hooks/show-notes.hook";
import { hrefOf, opensElsewhere } from "@/web/lib/routes";

const addressOf = (q: string) => hrefOf({ page: "notes", q, layout: null, note: null, view: null });

/** Quick-jump pills for All notes and every saved view, each with its layout icon. */
export function ViewsSection() {
  const views = useViews();
  const show = useShowNotes();
  const jump = (q: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    show(q);
  };
  return (
    <PageSection id="views" title="Views">
      <div className="flex flex-wrap gap-2">
        <LinkButton
          variant="outline"
          size="sm"
          className="rounded-full bg-card dark:bg-card"
          href={addressOf("")}
          onClick={jump("")}
        >
          <ListIcon />
          All notes
        </LinkButton>
        {views.map((view) => (
          <LinkButton
            key={view.id}
            variant="outline"
            size="sm"
            className="rounded-full bg-card dark:bg-card"
            href={addressOf(view.query)}
            onClick={jump(view.query)}
          >
            {isLayout(view.layout) ? <LayoutIcon layout={view.layout} /> : <SearchIcon />}
            {view.name}
          </LinkButton>
        ))}
      </div>
    </PageSection>
  );
}
