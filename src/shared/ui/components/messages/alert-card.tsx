import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ToneIcon } from "@/shared/ui/components/messages/notice";
import { cn } from "@/shared/ui/helpers/utils";

const TONES = {
  warning: "border-warning/50 bg-warning/10",
  error: "border-destructive/50 bg-destructive/10",
};

/**
 * The one look of something wrong that stays on the page: its tone's icon, edge and tint, the words
 * in the text color, and optionally actions, which drop below the words on a narrow screen. A
 * warning works all the same; an error doesn't until it is fixed.
 */
export function AlertCard({
  slot,
  tone,
  icon,
  label,
  title,
  children,
  action,
  className,
}: {
  /** Its `data-slot`, `pad-*`. */
  slot: string;
  tone: keyof typeof TONES;
  icon?: LucideIcon;
  /** Names it as a region of the page, for one a person goes back to. */
  label?: string;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const Root = label === undefined ? "div" : "section";
  return (
    <Root
      data-slot={slot}
      data-tone={tone}
      aria-label={label}
      className={cn(
        "flex flex-none flex-wrap items-center gap-3 rounded-lg border p-3.5 text-foreground",
        TONES[tone],
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 basis-56 gap-3">
        <ToneIcon tone={tone} icon={icon} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm wrap-anywhere">
          {title && <strong className="font-semibold">{title}</strong>}
          {children}
        </div>
      </div>
      {action}
    </Root>
  );
}
