import { ListIcon, SearchIcon } from "lucide-react";

import { hrefOf, opensElsewhere } from "@/app/ui/helpers/routes";
import { useViews } from "@/modules/notes/ui/hooks/notes.hook";
import { useShowNotes } from "@/modules/notes/ui/hooks/show-notes.hook";
import { isLayout } from "@/modules/views/domain/layouts";
import { LayoutIcon } from "@/modules/views/ui/components/layout-icon";
import { ShowAll } from "@/shared/ui/components/content/show-all";
import { LinkButton } from "@/shared/ui/components/controls/button";
import { PageSection } from "@/shared/ui/components/frame/page";
import { BUSY_DIM, busyAttrs } from "@/shared/ui/components/messages/busy";
import { Loading } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useShowAll } from "@/shared/ui/hooks/show-all.hook";

const addressOf = (q: string) => hrefOf({ page: "notes", q, layout: null, note: null, view: null });

/** Quick-jump pills for All notes and the saved views, each with its layout icon: a few, then all. */
export function ViewsSection() {
  const { views, answered, stale } = useViews();
  const { shown, cut, toggle } = useShowAll(views);
  const show = useShowNotes();
  const jump = (q: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    show(q);
  };
  return (
    <PageSection id="views" title={t.shell.views}>
      <div {...busyAttrs(stale)} className={cn(BUSY_DIM, "flex flex-wrap gap-2")}>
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
        {!answered && !stale && <Loading shape="chips" className="self-center" />}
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
