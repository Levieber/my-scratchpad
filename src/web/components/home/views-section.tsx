import { ListIcon, SearchIcon } from "lucide-react";

import { isLayout } from "@/shared/layouts";
import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { LinkButton } from "@/web/components/shell/button";
import { Loading } from "@/web/components/shell/loading";
import { PageSection } from "@/web/components/shell/page";
import { ShowAll } from "@/web/components/shell/show-all";
import { useViews, useViewsAnswered } from "@/web/hooks/notes.hook";
import { useShowAll } from "@/web/hooks/show-all.hook";
import { useShowNotes } from "@/web/hooks/show-notes.hook";
import { t } from "@/web/lib/lang";
import { hrefOf, opensElsewhere } from "@/web/lib/routes";

const addressOf = (q: string) => hrefOf({ page: "notes", q, layout: null, note: null, view: null });

/** Quick-jump pills for All notes and the saved views, each with its layout icon: a few, then all. */
export function ViewsSection() {
  const views = useViews();
  const answered = useViewsAnswered();
  const { shown, cut, toggle } = useShowAll(views);
  const show = useShowNotes();
  const jump = (q: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    show(q);
  };
  return (
    <PageSection id="views" title={t.shell.views}>
      <div className="flex flex-wrap gap-2">
        <LinkButton
          variant="outline"
          size="sm"
          className="rounded-full bg-card dark:bg-card"
          href={addressOf("")}
          onClick={jump("")}
        >
          <ListIcon />
          {t.notes.allNotes}
        </LinkButton>
        {shown.map((view) => (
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
        {!answered && <Loading className="self-center p-0" />}
        {cut && (
          <ShowAll
            all={t.home.showAllViews(views.length)}
            fewer={t.common.showFewer}
            className="self-center"
            {...toggle}
          />
        )}
      </div>
    </PageSection>
  );
}
