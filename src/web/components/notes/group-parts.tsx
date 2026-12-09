import { TriangleAlertIcon } from "lucide-react";

import type { GroupBy, GroupRules } from "@/shared/layouts";
import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { QuietLink } from "@/web/components/shell/quiet";
import { SectionLabel } from "@/web/components/shell/section-label";
import { useSearch } from "@/web/hooks/search.hook";
import { useOpenAs } from "@/web/hooks/show-notes.hook";
import type { Column } from "@/web/lib/board";
import { groupSearch, overLimit } from "@/web/lib/groups";
import { hrefOf, opensElsewhere } from "@/web/lib/routes";
import { cn } from "@/web/lib/utils";

/**
 * A group's heading on a Board or in Sections: its name and how many notes it holds, against its
 * limit when it has one. Over it, the count turns `destructive` with an icon and a line says by
 * how much: a warning, never a block (#25).
 */
export function GroupHeading({
  column,
  rules,
  className,
}: {
  column: Column;
  rules: GroupRules;
  className?: string;
}) {
  const n = column.notes.length;
  const over = overLimit(column, rules);
  return (
    <div className={cn("mx-1", className)}>
      <SectionLabel className="flex items-baseline justify-between gap-1.5">
        <span className="min-w-0 wrap-anywhere">{column.label}</span>
        <span
          className={cn(
            "flex flex-none items-center gap-1 font-normal tabular-nums",
            over && "text-destructive",
          )}
        >
          {over && <TriangleAlertIcon aria-hidden className="size-3.5 self-center" />}
          {n}
          {rules.limit !== undefined && (
            <>
              <span aria-hidden> / </span>
              <span className="sr-only"> of at most </span>
              {rules.limit}
            </>
          )}
        </span>
      </SectionLabel>
      {over && (
        <p className="text-caption text-destructive">
          {n - rules.limit!} over its limit of {rules.limit}
        </p>
      )}
    </div>
  );
}

/**
 * Under a group showing only its latest notes: "All N in Done →", the search narrowed to the
 * group, opened as a list. Where no search opens from, or the group is the checklist's, a count.
 */
export function GroupMore({
  column,
  groupBy,
  more,
  space: lane,
}: {
  column: Column;
  groupBy: GroupBy;
  more: number;
  /** A board lane's Space: its count is the lane's, so the group opens kept to it. */
  space?: string | undefined;
}) {
  const { query } = useLayoutSettings();
  const openAs = useOpenAs();
  const search = useSearch();
  const space = lane ?? search.space;
  if (more <= 0) return null;
  const q = query === undefined ? null : groupSearch(query, groupBy, column);
  const all = column.notes.length;
  if (q === null) return <p className="mx-1 text-caption text-muted-foreground">and {more} more</p>;
  return (
    <QuietLink
      className="mx-1 text-caption"
      href={hrefOf({ page: "notes", q, layout: "list", space })}
      onClick={(e) => {
        if (opensElsewhere(e)) return;
        e.preventDefault();
        openAs(q, "list", space);
      }}
    >
      All {all} in {column.label} →
    </QuietLink>
  );
}
