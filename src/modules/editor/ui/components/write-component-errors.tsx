import { ChevronDownIcon, CornerDownRightIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { bodyRef } from "@/app/ui/hooks/focus";
import { AUTHORING_LANG, problemHeading } from "@/modules/blocks/domain/authoring-errors";
import { componentProblems } from "@/modules/blocks/domain/component-problems";
import { Button } from "@/shared/ui/components/controls/button";
import { DisclosureButton } from "@/shared/ui/components/controls/disclosure-button";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/** Where a line of the text starts and ends. */
const spanOf = (lines: readonly string[], line: number) => {
  const start = lines.slice(0, line - 1).reduce((at, text) => at + text.length + 1, 0);
  return [start, start + (lines[line - 1]?.length ?? 0)] as const;
};

function jumpToLine(lines: readonly string[], line: number) {
  const el = bodyRef.current;
  if (!el) return;
  el.focus();
  el.setSelectionRange(...spanOf(lines, line));
  const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 24;
  el.scrollTop = Math.max(0, (line - 1) * lineHeight - el.clientHeight / 3);
}

/** What is wrong with the blocks as they are written, under the text, each with a way to its line. */
export function WriteComponentErrors({ value }: { value: string }) {
  const problems = useMemo(() => componentProblems(value), [value]);
  const lines = useMemo(() => value.split("\n"), [value]);
  const [open, setOpen] = useState(true);
  if (!problems.length) return null;
  const label = t.components.errorCount(problems.length);
  return (
    <AlertCard
      slot="pad-component-errors"
      tone="error"
      label={label}
      className="mx-5 mt-2 mb-4 max-wide:mx-3"
      title={
        <DisclosureButton
          size="xs"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
          className="-my-0.5 -ml-2 max-w-full min-w-0 gap-1.5 text-sm font-semibold"
        >
          <span className="truncate">{label}</span>
          <ChevronDownIcon
            className={cn("size-3.5 shrink-0 transition-transform", !open && "-rotate-90")}
            aria-hidden="true"
          />
        </DisclosureButton>
      }
    >
      {open && (
        <ul className="mt-1.5 flex max-h-[28dvh] flex-col gap-3 overflow-y-auto">
          {problems.map((problem, i) => {
            const { line = 1, message } = problem;
            const text = lines[line - 1]?.trim();
            return (
              <li
                key={`${line}-${i}`}
                data-slot="pad-component-error"
                className="flex flex-col gap-1"
              >
                <p lang={AUTHORING_LANG}>
                  <strong className="font-semibold">{problemHeading(problem)}</strong>{" "}
                  <span>{message}</span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {text && (
                    <code className="max-w-full truncate rounded-sm bg-card px-1.5 py-0.5 font-mono text-xs">
                      {text}
                    </code>
                  )}
                  {/* Ghost: an outline button's opaque page-colored fill shows as a grey patch on the tint. */}
                  <Button variant="ghost" size="xs" onClick={() => jumpToLine(lines, line)}>
                    <CornerDownRightIcon aria-hidden="true" />
                    {t.components.goToLine(line)}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </AlertCard>
  );
}
