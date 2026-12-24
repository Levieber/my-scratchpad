import { Code2Icon } from "lucide-react";
import { useState } from "react";

import { ConflictPane } from "@/modules/editor/ui/components/conflict-pane";
import type { ConflictBlock as ConflictData, ConflictChoice } from "@/shared/diff/conflicts";
import { CONFLICT_MARKERS } from "@/shared/diff/merge";
import { Badge } from "@/shared/ui/components/content/badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Textarea } from "@/shared/ui/components/controls/text-input";
import { Toggle } from "@/shared/ui/components/controls/toggle";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * VS Code-style inline conflict card shared by Read and Write views: header with Raw toggle and
 * Keep both, plus two tinted panes placing Keep yours / Keep other inside the version they pick.
 */
export function ConflictBlock({
  conflict,
  total,
  mode,
  active = false,
  raw: controlledRaw,
  onRawChange,
  onResolve,
  onChangeRaw,
  onFocusRaw,
}: {
  conflict: ConflictData;
  total: number;
  mode: "read" | "write";
  active?: boolean | undefined;
  raw?: boolean | undefined;
  onRawChange?: ((open: boolean) => void) | undefined;
  onResolve?: ((index: number, choice: ConflictChoice) => void) | undefined;
  onChangeRaw?: ((index: number, nextRaw: string) => void) | undefined;
  onFocusRaw?: ((el: HTMLTextAreaElement) => void) | undefined;
}) {
  const [localRaw, setLocalRaw] = useState(false);
  const raw = controlledRaw ?? localRaw;
  const setRaw = onRawChange ?? setLocalRaw;
  const title = t.editor.conflicts.of(conflict.index + 1, total);
  const mono = mode === "write";
  const interactive = onResolve !== undefined;

  return (
    <section
      data-slot="pad-conflict-block"
      data-conflict-index={conflict.index}
      aria-label={title}
      className={cn(
        "my-3 overflow-hidden rounded-lg border bg-card",
        active ? "border-warning" : "border-border",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-rail px-3 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">{title}</span>
        {interactive && (
          <div className="flex items-center gap-1.5">
            <Toggle
              variant="outline"
              size="sm"
              className="bg-card"
              value={raw}
              onValueChange={setRaw}
            >
              <Code2Icon className="size-3.5" aria-hidden="true" />
              {t.editor.conflicts.raw}
            </Toggle>
            <Button variant="ghost" size="sm" onClick={() => onResolve(conflict.index, "both")}>
              {t.editor.conflicts.keepBoth}
            </Button>
          </div>
        )}
      </div>

      {raw ? (
        mode === "write" && onChangeRaw ? (
          <Textarea
            className="min-h-24 resize-y rounded-none border-0 bg-card p-3.5 font-mono text-base/[1.6] shadow-none focus-ring-inset dark:bg-card"
            aria-label={t.editor.conflicts.rawEditor(conflict.index + 1)}
            value={conflict.raw}
            onFocus={onFocusRaw ? (e) => onFocusRaw(e.currentTarget) : undefined}
            onValueChange={(next) => onChangeRaw(conflict.index, next)}
          />
        ) : (
          <pre className="overflow-x-auto bg-card p-3.5 font-mono text-sm/[1.6] whitespace-pre-wrap wrap-break-word text-foreground">
            {conflict.raw}
          </pre>
        )
      ) : (
        <div>
          <ConflictPane
            className="border-l-success bg-diff-add"
            header={
              mono ? (
                <span className="font-mono text-xs text-success">
                  {conflict.mineLabel ? `<<<<<<< ${conflict.mineLabel}` : CONFLICT_MARKERS.mine}
                </span>
              ) : (
                <span className="text-label font-semibold tracking-wide text-success uppercase">
                  {t.editor.conflicts.yourEdit}
                </span>
              )
            }
            actionLabel={t.editor.conflicts.keepYours}
            onAction={interactive ? () => onResolve(conflict.index, "mine") : undefined}
            lines={conflict.mineLines}
            mono={mono}
            sideName={t.editor.conflicts.yourEdit}
          />
          {mono && (
            <div
              className="border-y border-border bg-rail px-3.5 py-0.5 font-mono text-xs text-muted-foreground"
              aria-hidden="true"
            >
              {CONFLICT_MARKERS.split}
            </div>
          )}
          <ConflictPane
            className={cn("border-l-primary bg-accent", !mono && "border-t border-t-border")}
            header={
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-label font-semibold tracking-wide text-accent-foreground uppercase">
                  {t.editor.conflicts.savedElsewhere}
                </span>
                {conflict.author && (
                  <Badge variant="outline" className="bg-card text-accent-foreground">
                    {conflict.author}
                  </Badge>
                )}
              </div>
            }
            actionLabel={t.editor.conflicts.keepOther}
            onAction={interactive ? () => onResolve(conflict.index, "theirs") : undefined}
            lines={conflict.theirsLines}
            mono={mono}
            sideName={t.editor.conflicts.savedElsewhere}
            footer={
              mono && (
                <div className="mt-2 font-mono text-xs text-accent-foreground" aria-hidden="true">
                  {conflict.theirsLabel
                    ? `>>>>>>> ${conflict.theirsLabel}`
                    : CONFLICT_MARKERS.theirs}
                </div>
              )
            }
          />
        </div>
      )}
    </section>
  );
}
