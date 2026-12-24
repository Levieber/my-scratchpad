import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { DisclosureButton } from "@/shared/ui/components/controls/disclosure-button";
import { cn } from "@/shared/ui/helpers/utils";

const GROUP = "flex min-w-0 flex-col gap-0.5";

type Labelled = {
  label: string;
  /** How many it holds; none until the server has said. */
  count: number | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * The rail's first block (Home), a plain one, since a group without a name says nothing; or a
 * labelled part of it (Views, Pages), a group named by its label, which opens and closes it and
 * says how many it holds either way.
 */
export function RailGroup({
  children,
  ...labelled
}: { children: ReactNode } & ({ label?: undefined } | Labelled)) {
  const id = useId();
  if (labelled.label === undefined)
    return (
      <div data-slot="pad-rail-group" className={GROUP}>
        {children}
      </div>
    );
  const { label, count, open, onOpenChange } = labelled;
  return (
    <fieldset data-slot="pad-rail-group" aria-labelledby={id} className={GROUP}>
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
      {open && children}
    </fieldset>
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
