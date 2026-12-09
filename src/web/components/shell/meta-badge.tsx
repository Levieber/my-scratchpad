import type { ComponentProps } from "react";

import { Badge } from "@/web/components/shell/badge";
import { cn } from "@/web/lib/utils";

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
      variant={muted ? "ghost" : variant}
      // An outline badge labels rather than stands out (reference, current): quiet text.
      className={cn(
        "h-4 px-1.5 text-label",
        (variant === "outline" || muted) && "text-muted-foreground",
        muted && "bg-muted font-normal",
        className,
      )}
      {...props}
    />
  );
}
