import { ChevronDownIcon, ChevronUpIcon, XIcon } from "lucide-react";

import { AlertCard } from "@/web/components/shell/alert-card";
import { Button } from "@/web/components/shell/button";
import { Hint } from "@/web/components/shell/hint";
import { IconButton } from "@/web/components/shell/icon-button";
import { t } from "@/web/lib/lang";
import type { TitleConflict } from "@/web/lib/sync";

/**
 * Compact, bounded warning banner rendered above the note sheet whenever the open note body holds
 * conflict blocks or a sync detected a concurrent rename elsewhere.
 */
export function ConflictBanner({
  count,
  activeIndex,
  onJump,
  titleConflict,
  onUseOtherTitle,
  onDismissTitle,
}: {
  count: number;
  activeIndex: number;
  onJump: (delta: -1 | 1) => void;
  titleConflict: TitleConflict | null;
  onUseOtherTitle: () => void;
  onDismissTitle: () => void;
}) {
  if (count === 0 && !titleConflict) return null;
  const [summaryCount, summaryRest] = t.editor.conflicts.summary(count);
  const titleParts = titleConflict ? t.editor.conflicts.alsoRenamed(titleConflict.title) : null;

  return (
    <section
      data-slot="pad-conflict-banner"
      aria-label={t.editor.conflicts.region}
      className="flex flex-col gap-2"
    >
      {count > 0 && (
        <AlertCard
          slot="pad-conflict-count"
          tone="warning"
          className="flex-nowrap py-2"
          action={
            count > 1 && (
              <div className="flex flex-none items-center gap-1">
                <span className="px-1 text-xs text-muted-foreground tabular-nums">
                  {activeIndex + 1} / {count}
                </span>
                <IconButton
                  label={t.editor.conflicts.previous}
                  size="icon-sm"
                  onClick={() => onJump(-1)}
                >
                  <ChevronUpIcon />
                </IconButton>
                <IconButton
                  label={t.editor.conflicts.next}
                  size="icon-sm"
                  onClick={() => onJump(1)}
                >
                  <ChevronDownIcon />
                </IconButton>
              </div>
            )
          }
        >
          <p>
            <strong className="font-semibold">{summaryCount}</strong> {summaryRest}
          </p>
        </AlertCard>
      )}
      {titleConflict && titleParts && (
        <AlertCard
          slot="pad-conflict-title"
          tone="warning"
          className="py-2"
          action={
            <div className="flex flex-none items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={onUseOtherTitle}>
                {t.editor.conflicts.pickOtherTitle}
              </Button>
              <IconButton label={t.common.dismiss} size="icon-sm" onClick={onDismissTitle}>
                <XIcon />
              </IconButton>
            </div>
          }
        >
          <Hint label={titleConflict.title}>
            <p className="truncate">
              {titleParts[0]} <span className="font-medium">{titleParts[1]}</span>
            </p>
          </Hint>
        </AlertCard>
      )}
    </section>
  );
}
