import { type ReactNode, useState } from "react";

import { Button } from "@/shared/ui/components/controls/button";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

const PREVIEW_LINES = 6;

/** One side of a conflict block: tinted pane, version header with its action button, and line cap. */
export function ConflictPane({
  className,
  header,
  actionLabel,
  onAction,
  lines,
  mono,
  sideName,
  footer,
}: {
  className: string;
  header: ReactNode;
  actionLabel: string;
  onAction?: (() => void) | undefined;
  lines: readonly string[];
  mono: boolean;
  sideName: string;
  footer?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const hidden = lines.length - PREVIEW_LINES;
  const shown = expanded || hidden <= 0 ? lines : lines.slice(0, PREVIEW_LINES);

  return (
    <div className={cn("border-l-3 px-3.5 py-2.5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {header}
        {onAction && (
          <Button variant="outline" size="sm" className="bg-card" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
      </div>
      {lines.length === 0 ? (
        <p className="mt-1.5 text-caption text-muted-foreground italic">
          {t.editor.conflicts.emptyVersion}
        </p>
      ) : (
        <div className="mt-1.5">
          <div
            className={cn(
              "text-sm/[1.6] whitespace-pre-wrap wrap-break-word text-foreground",
              mono ? "font-mono" : "font-sans",
            )}
          >
            {shown.join("\n")}
          </div>
          {hidden > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1 -ml-2 text-xs text-muted-foreground hover:text-foreground"
              aria-label={
                expanded
                  ? t.editor.conflicts.showLessIn(sideName)
                  : t.editor.conflicts.showMoreLinesIn(hidden, sideName)
              }
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? t.common.showLess : t.editor.conflicts.showMoreLines(hidden)}
            </Button>
          )}
        </div>
      )}
      {footer}
    </div>
  );
}
