import { AlertTriangleIcon, ChevronDownIcon, CornerDownRightIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { AUTHORING_LANG, blockError } from "@/shared/authoring-errors";
import { type BodyComponentError, componentErrorsInBody } from "@/shared/components";
import { Button } from "@/web/components/shell/button";
import { DisclosureButton } from "@/web/components/shell/disclosure-button";
import { bodyRef } from "@/web/hooks/focus";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

function jumpToLine(entry: BodyComponentError) {
  const el = bodyRef.current;
  if (!el) return;
  el.focus();
  el.setSelectionRange(entry.start, entry.end);
  const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 24;
  el.scrollTop = Math.max(0, (entry.line - 1) * lineHeight - el.clientHeight / 3);
}

function BlockError({ entry: { name, error, line } }: { entry: BodyComponentError }) {
  const { heading, reason } = blockError(name, error, line);
  return (
    <p lang={AUTHORING_LANG} className="min-w-0">
      <strong className="font-semibold">{heading}</strong> <span>{reason}</span>
    </p>
  );
}

/** Collapsible live component-error tray at the bottom of Write mode with jump-to-line actions. */
export function WriteComponentErrors({ value }: { value: string }) {
  const errors = useMemo(() => componentErrorsInBody(value), [value]);
  const [open, setOpen] = useState(true);
  if (!errors.length) return null;
  const label = t.components.errorCount(errors.length);
  return (
    <section
      data-slot="pad-component-errors"
      aria-label={label}
      className="flex-none rounded-b-lg border-t border-destructive/30 bg-diff-del"
    >
      <div className="flex items-center px-5 py-1 max-wide:px-3">
        <DisclosureButton
          size="xs"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
          className="-ml-2 min-w-0 gap-1.5 font-semibold text-destructive"
        >
          <AlertTriangleIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
          <ChevronDownIcon
            className={cn("size-3.5 shrink-0 transition-transform", !open && "-rotate-90")}
            aria-hidden="true"
          />
        </DisclosureButton>
      </div>
      {open && (
        <ul className="max-h-[28dvh] divide-y divide-destructive/15 overflow-y-auto border-t border-destructive/20">
          {errors.map((entry, i) => (
            <li
              key={`${entry.name}-${entry.line}-${i}`}
              data-slot="pad-component-error"
              className="flex flex-col gap-1.5 px-5 py-2 text-xs text-destructive max-wide:px-3"
            >
              <BlockError entry={entry} />
              <div className="flex flex-wrap items-center gap-2">
                {entry.lineText && (
                  <code className="max-w-full truncate rounded-sm bg-card px-1.5 py-0.5 font-mono text-xs text-foreground">
                    {entry.lineText}
                  </code>
                )}
                {/* Ghost: an outline button's opaque page-colored fill shows as a grey patch on the red tray. */}
                <Button
                  variant="ghost"
                  size="xs"
                  destructive
                  className="text-destructive"
                  onClick={() => jumpToLine(entry)}
                >
                  <CornerDownRightIcon aria-hidden="true" />
                  {t.components.goToLine(entry.line)}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
