import { useMemo } from "react";

import { type BodyComponentError, componentErrorsInBody } from "@/shared/components";
import { ComponentErrorCallout } from "@/web/components/notes/component-error";
import { QuietButton } from "@/web/components/shell/quiet";
import { bodyRef } from "@/web/hooks/focus";
import { t } from "@/web/lib/lang";

function jumpToLine(entry: BodyComponentError) {
  const el = bodyRef.current;
  if (!el) return;
  el.focus();
  el.setSelectionRange(entry.start, entry.end);
  const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 24;
  el.scrollTop = Math.max(0, (entry.line - 1) * lineHeight - el.clientHeight / 3);
}

/** Live component parse errors shown at the bottom of Write mode with jump-to-line actions. */
export function WriteComponentErrors({ value }: { value: string }) {
  const errors = useMemo(() => componentErrorsInBody(value), [value]);
  if (!errors.length) return null;
  return (
    <div className="flex max-h-[30dvh] flex-none flex-col gap-2 overflow-y-auto border-t border-border px-6 py-2.5 max-wide:px-3.5">
      {errors.map((entry, i) => (
        <ComponentErrorCallout
          key={`${entry.name}-${entry.line}-${i}`}
          name={entry.name}
          error={entry.error}
          line={entry.line}
          snippet={entry.lineText}
          action={
            <QuietButton
              className="shrink-0 font-medium text-destructive"
              onClick={() => jumpToLine(entry)}
            >
              {t.components.goToLine(entry.line)}
            </QuietButton>
          }
          compact
        />
      ))}
    </div>
  );
}
