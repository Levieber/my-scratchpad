import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { type BackupDay, shortDay } from "@/modules/data/ui/helpers/backup-days";
import { Button } from "@/shared/ui/components/controls/button";
import { t } from "@/shared/ui/helpers/lang";

/** What turns the pages of the days with a backup, and which days this page has. */
export function BackupPages({
  days,
  first,
  last,
  onTurn,
}: {
  days: readonly BackupDay[];
  first: boolean;
  last: boolean;
  /** -1 to the newer days, 1 to the older ones. */
  onTurn: (by: -1 | 1) => void;
}) {
  // Not `disabled` at the ends: whoever pressed one to get there would lose their place.
  const turn = (by: -1 | 1, end: boolean) => ({
    variant: "outline" as const,
    "aria-disabled": end || undefined,
    className: "aria-disabled:opacity-50",
    onClick: () => {
      if (!end) onTurn(by);
    },
  });
  return (
    <nav
      aria-label={t.backups.pages}
      className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3"
    >
      <Button {...turn(-1, first)}>
        <ChevronLeftIcon aria-hidden />
        {t.backups.newer}
      </Button>
      {/* On a phone, on a line of its own: beside the buttons, the dates break in some languages. */}
      <span
        aria-live="polite"
        className="text-center text-xs text-muted-foreground tabular-nums max-wide:-order-1 max-wide:basis-full"
      >
        {shortDay(days.at(-1)!.day)} – {shortDay(days[0]!.day)}
      </span>
      <Button {...turn(1, last)}>
        {t.backups.older}
        <ChevronRightIcon aria-hidden />
      </Button>
    </nav>
  );
}
