import {
  CircleCheckIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/ui/helpers/utils";
import { wholeId } from "@/shared/ui/helpers/whole-id";

export type Tone = "working" | "success" | "warning" | "error";

const TONES: Record<Tone, { icon: LucideIcon; color: string }> = {
  working: { icon: Loader2Icon, color: "text-muted-foreground" },
  success: { icon: CircleCheckIcon, color: "text-success" },
  warning: { icon: TriangleAlertIcon, color: "text-warning" },
  error: { icon: OctagonXIcon, color: "text-destructive" },
};

/** The icon of a tone, in its color: what tells the kinds apart besides the words. */
export function ToneIcon({
  tone,
  icon,
  compact = false,
}: {
  tone: Tone;
  icon?: LucideIcon | undefined;
  /** For small text (the footer): 14 px instead of 16. */
  compact?: boolean;
}) {
  const { icon: Own, color } = TONES[tone];
  const Icon = icon ?? Own;
  return (
    <Icon
      aria-hidden
      data-tone={tone}
      className={cn(
        "flex-none",
        compact ? "size-3.5" : "mt-0.5 size-4",
        color,
        tone === "working" && "animate-spin motion-reduce:animate-none",
      )}
    />
  );
}

/**
 * One line that says how an action or a place stands: an icon of its own kind (not the color
 * alone) beside the words, which stay in the text color. A warning is what can't be done now
 * (offline); an error is what was refused (a wrong token).
 */
export function Notice({
  tone,
  children,
  className,
  icon,
}: {
  tone: Tone;
  children: ReactNode;
  className?: string;
  /** In place of the tone's own icon (offline has one). */
  icon?: LucideIcon;
}) {
  const Root = tone === "error" ? "p" : "output";
  return (
    <Root
      data-slot="pad-notice"
      data-tone={tone}
      role={tone === "error" ? "alert" : undefined}
      className={cn("flex items-start gap-1.5 text-sm", className)}
    >
      <ToneIcon tone={tone} icon={icon} />
      <span className="min-w-0 wrap-anywhere">
        {typeof children === "string" ? wholeId(children) : children}
      </span>
    </Root>
  );
}
