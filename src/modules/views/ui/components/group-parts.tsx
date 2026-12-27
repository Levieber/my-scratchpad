import { TriangleAlertIcon } from "lucide-react";

import { hrefOf, opensElsewhere } from "@/app/ui/helpers/routes";
import { useOpenAs } from "@/modules/notes/ui/hooks/show-notes.hook";
import { useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import type { GroupBy } from "@/modules/views/domain/layouts";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { GroupTotals } from "@/modules/views/ui/components/totals-line";
import { type Group, groupSearch, overLimit } from "@/modules/views/ui/helpers/groups";
import { QuietLink } from "@/shared/ui/components/content/quiet";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * A group's heading on a Board or in Sections: its name and how many notes it holds, against its
 * limit when it has one. Over it, the count turns `destructive` with an icon and a line says by
 * how much: a warning, never a block.
 */
export function GroupHeading({
  group,
  answered,
  className,
}: {
  group: Group;
  /** Whether the notes are known: before that the heading gives no figure. */
  answered: boolean;
  className?: string;
}) {
  const { label, notes, shown, rules } = group;
  const over = overLimit(group);
  return (
    <div className={cn("mx-1", className)}>
      <SectionLabel className="flex items-baseline justify-between gap-1.5">
        <span className="min-w-0 wrap-anywhere">{label}</span>
        {answered && (
          <span
            className={cn(
              "flex flex-none items-baseline gap-1 font-normal normal-case tabular-nums",
              over > 0 && "text-destructive",
            )}
          >
            {over > 0 && <TriangleAlertIcon aria-hidden className="size-3.5 self-center" />}
            {rules.limit === undefined && shown.length < notes.length && (
              <>
                {shown.length} {t.groups.of}{" "}
              </>
            )}
            {notes.length}
            {rules.limit !== undefined && (
              <>
                <span aria-hidden> / </span>
                <span className="sr-only"> {t.groups.ofAtMost} </span>
                {rules.limit}
              </>
            )}
          </span>
        )}
      </SectionLabel>
      {over > 0 && (
        <p className="text-caption text-destructive">{t.groups.overLimit(over, rules.limit!)}</p>
      )}
      <GroupTotals groupKey={group.key} />
    </div>
  );
}

/**
 * Under a group showing only its latest notes: "All N in Done →", the search narrowed to the
 * group, opened as a list. Where no search opens from, or the group is the checklist's, a count.
 */
export function GroupMore({
  group,
  groupBy,
  className,
}: {
  group: Group;
  groupBy: GroupBy;
  className?: string;
}) {
  const { query } = useLayoutSettings();
  const openAs = useOpenAs();
  const space = useSearchValue((s) => s.space);
  const all = group.notes.length;
  const more = all - group.shown.length;
  if (more === 0) return null;
  const q = query === undefined ? null : groupSearch(query, groupBy, group);
  if (q === null)
    return (
      <p className={cn("mx-1 text-caption text-muted-foreground", className)}>
        {t.groups.andMore(more)}
      </p>
    );
  return (
    <QuietLink
      className={cn("mx-1 text-caption", className)}
      href={hrefOf({ page: "notes", q, layout: "list", space })}
      onClick={(e) => {
        if (opensElsewhere(e)) return;
        e.preventDefault();
        openAs(q, "list");
      }}
    >
      {t.groups.allIn(all, group.label)}
    </QuietLink>
  );
}
