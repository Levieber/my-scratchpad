import { AlertTriangleIcon, ChevronDownIcon, ChevronUpIcon, XIcon } from "lucide-react";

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
      className="flex flex-col divide-y divide-border rounded-lg border border-border border-l-3 border-l-warning bg-card text-caption"
    >
      {count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <AlertTriangleIcon aria-hidden="true" className="size-4 flex-none text-warning" />
            <p className="min-w-0 text-muted-foreground">
              <strong className="font-semibold text-foreground">{summaryCount}</strong>{" "}
              {summaryRest}
            </p>
          </div>
          {count > 1 && (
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
              <IconButton label={t.editor.conflicts.next} size="icon-sm" onClick={() => onJump(1)}>
                <ChevronDownIcon />
              </IconButton>
            </div>
          )}
        </div>
      )}
      {titleConflict && titleParts && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <Hint label={titleConflict.title}>
            <p className="min-w-0 flex-1 truncate text-muted-foreground max-wide:flex-[1_1_100%]">
              {titleParts[0]} <span className="font-medium text-foreground">{titleParts[1]}</span>
            </p>
          </Hint>
          <div className="flex flex-none items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={onUseOtherTitle}>
              {t.editor.conflicts.pickOtherTitle}
            </Button>
            <IconButton label={t.common.dismiss} size="icon-sm" onClick={onDismissTitle}>
              <XIcon />
            </IconButton>
          </div>
        </div>
      )}
    </section>
  );
}
