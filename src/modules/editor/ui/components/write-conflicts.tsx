import { useMemo } from "react";

import { bodyRef } from "@/app/ui/hooks/focus";
import { ConflictBlock } from "@/modules/editor/ui/components/conflict-block";
import {
  type ConflictBlock as ConflictData,
  type ConflictChoice,
  replaceTextSegment,
  splitConflicts,
} from "@/shared/diff/conflicts";
import { Textarea } from "@/shared/ui/components/controls/text-input";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

type WriteItem =
  | { kind: "conflict"; conflict: ConflictData }
  | { kind: "text"; startLine: number; endLine: number; text: string; number: number };

/**
 * Write view when the body contains conflict blocks: surrounding paragraphs stay inline-editable
 * textareas while each conflict renders as a highlighted monospace card with an inline Raw editor.
 */
export function WriteConflicts({
  value,
  onChange,
  readOnly,
  font,
  activeConflict,
  rawConflicts,
  onToggleRawConflict,
  onResolveConflict,
  onChangeConflictRaw,
}: {
  value: string;
  onChange: (body: string) => void;
  readOnly?: boolean | undefined;
  font: "mono" | "sans";
  activeConflict?: number | undefined;
  rawConflicts?: ReadonlySet<number> | undefined;
  onToggleRawConflict?: ((index: number, open: boolean) => void) | undefined;
  onResolveConflict?: ((index: number, choice: ConflictChoice) => void) | undefined;
  onChangeConflictRaw?: ((index: number, nextRaw: string) => void) | undefined;
}) {
  const items = useMemo(() => {
    const segments = splitConflicts(value);
    const total = segments.filter((s) => s.type === "conflict").length;
    const numbered: WriteItem[] = [];
    let section = 0;
    for (const seg of segments) {
      if (seg.type === "conflict") {
        numbered.push({ kind: "conflict", conflict: seg.conflict });
      } else if (seg.text.trim()) {
        numbered.push({
          kind: "text",
          startLine: seg.startLine,
          endLine: seg.endLine,
          text: seg.text,
          number: ++section,
        });
      }
    }
    return { total, numbered };
  }, [value]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4 max-wide:px-3.5 max-wide:py-3">
      {items.numbered.map((item) =>
        item.kind === "conflict" ? (
          <ConflictBlock
            key={`c-${item.conflict.index}`}
            conflict={item.conflict}
            total={items.total}
            mode="write"
            active={items.total > 1 && activeConflict === item.conflict.index}
            raw={rawConflicts?.has(item.conflict.index)}
            onRawChange={
              onToggleRawConflict
                ? (open) => onToggleRawConflict(item.conflict.index, open)
                : undefined
            }
            onResolve={readOnly ? undefined : onResolveConflict}
            onChangeRaw={readOnly ? undefined : onChangeConflictRaw}
            onFocusRaw={(el) => {
              bodyRef.current = el;
            }}
          />
        ) : (
          <Textarea
            key={`t-${item.number}`}
            className={cn(
              "min-h-0 resize-none border-transparent bg-transparent p-0 text-base/[1.6] tab-4 shadow-none dark:bg-transparent",
              font === "mono" ? "font-mono" : "font-sans",
            )}
            aria-label={t.editor.conflicts.textSection(item.number)}
            value={item.text}
            readOnly={readOnly}
            onFocus={(e) => {
              bodyRef.current = e.currentTarget;
            }}
            onValueChange={(next) =>
              onChange(replaceTextSegment(value, item.startLine, item.endLine, next))
            }
          />
        ),
      )}
    </div>
  );
}
