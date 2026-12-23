import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useSaid } from "@/web/hooks/said.hook";
import { wholeId } from "@/web/lib/whole-id";

/**
 * A warning on the warning color: an icon, what is wrong and what it means, and optionally one
 * action, which drops below the words on a narrow screen. The icon wraps with its words, never
 * alone.
 */
export function WarningCard({
  slot,
  icon: Icon,
  title,
  body,
  action,
}: {
  /** Its `data-slot`, `pad-*`. */
  slot: string;
  icon: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  const said = { title: useSaid(title), body: useSaid(body) };
  return (
    <div
      data-slot={slot}
      className="flex flex-none flex-wrap items-center gap-3 rounded-lg border border-warning/50 bg-warning/10 p-3.5"
    >
      <div className="flex min-w-0 flex-1 basis-56 gap-3">
        <Icon aria-hidden className="mt-0.5 size-4 flex-none text-warning" />
        {/* Its room is kept from the start: the words arrive a frame later, to be read out. */}
        <output className="flex min-h-10 min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-semibold">{said.title}</span>
          <span className="text-caption text-pretty text-muted-foreground">
            {wholeId(said.body)}
          </span>
        </output>
      </div>
      {action}
    </div>
  );
}
