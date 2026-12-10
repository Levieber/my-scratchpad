import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

import { DisclosureButton } from "@/web/components/shell/disclosure-button";
import { SectionLabel } from "@/web/components/shell/section-label";
import { cn } from "@/web/lib/utils";

/**
 * A labelled part of the rail (Views, Pages), a group named by its label; or the unlabelled first
 * one (Home), a plain block, since a group without a name says nothing. With `onOpenChange`, its
 * label opens and closes it, and says how many it holds (`count`) either way.
 */
export function RailGroup({
  label,
  count,
  open = true,
  onOpenChange,
  children,
}: {
  label?: string;
  count?: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  const Group = label ? "fieldset" : "div";
  return (
    <Group
      data-slot="pad-rail-group"
      aria-labelledby={label ? id : undefined}
      className="flex min-w-0 flex-col gap-0.5"
    >
      {label && !onOpenChange && (
        <SectionLabel id={id} render={<div />} className="px-2 pt-0.5 pb-1">
          {label}
        </SectionLabel>
      )}
      {label && onOpenChange && (
        <DisclosureButton
          size="xs"
          aria-expanded={open}
          aria-labelledby={id}
          aria-describedby={count === undefined ? undefined : `${id}-count`}
          className="w-full justify-start px-2 text-muted-foreground"
          onClick={() => onOpenChange(!open)}
        >
          <ChevronRightIcon className={cn("transition-transform", open && "rotate-90")} />
          <SectionLabel id={id} render={<span />} className="min-w-0 flex-1 truncate text-left">
            {label}
          </SectionLabel>
          {count !== undefined && <RailCount id={`${id}-count`}>{count}</RailCount>}
        </DisclosureButton>
      )}
      {open && children}
    </Group>
  );
}

/** How many a place or a group holds, in quiet figures: its description, not part of its name. */
export function RailCount({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="pad-rail-count"
      className={cn("flex-none text-xs font-normal text-muted-foreground tabular-nums", className)}
      {...props}
    />
  );
}
