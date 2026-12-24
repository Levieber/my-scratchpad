import type { ComponentProps } from "react";

import { Badge } from "@/shared/ui/components/content/badge";
import { cn } from "@/shared/ui/helpers/utils";

type Variant = ComponentProps<typeof Badge>["variant"] | "muted";

/**
 * A badge inside a line of small text (a note's meta line, a revision's author): Badge, a size
 * down, so it sits on the line rather than raising it. `muted` is a quiet pill for what is listed
 * rather than flagged (a tag in the table), so an agent's tinted badge still stands out beside it.
 */
export function MetaBadge({
  className,
  variant,
  ...props
}: Omit<ComponentProps<typeof Badge>, "variant"> & { variant?: Variant }) {
  const muted = variant === "muted";
  return (
    <Badge
      data-slot="pad-meta-badge"
      // A muted one is an outline badge filled in: outline's hover is for links only, where
      // ghost's would lift a tag that does nothing when pressed.
      variant={muted ? "outline" : variant}
      // An outline badge labels rather than stands out (current): quiet text.
      className={cn(
        // leading-none: label's 1.5 line height is taller than the 16 px badge, which sat the text high.
        "h-4 px-1.5 text-label leading-none",
        (variant === "outline" || muted) && "text-muted-foreground",
        muted && "border-transparent bg-muted font-normal",
        className,
      )}
      {...props}
    />
  );
}
