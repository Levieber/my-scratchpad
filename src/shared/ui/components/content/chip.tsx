import { cva } from "class-variance-authority";
import { ChevronDownIcon, XIcon } from "lucide-react";

import { Button } from "@/shared/ui/components/controls/button";
import { MultiChoiceItem } from "@/shared/ui/components/controls/choice";
import { cn } from "@/shared/ui/helpers/utils";

// The chips above the list (tags, operators, the board's columns): one shape, and Toggle's chosen look (a
// solid fill), so a row of them reads as one control. docs/design-components.md, "Chips".
const chipVariants = cva("rounded-full font-normal", {
  variants: {
    size: {
      sm: "h-6 min-w-6 gap-1 px-2 text-xs leading-none",
    },
  },
  defaultVariants: { size: "sm" },
});

/** A chip that is pressed or not, inside a MultiChoice (one tab stop, arrow keys between). */
export function ChipToggle({
  className,
  ...props
}: Omit<React.ComponentProps<typeof MultiChoiceItem>, "size" | "variant">) {
  return (
    <MultiChoiceItem
      data-slot="pad-chip-toggle"
      variant="outline"
      className={cn(chipVariants(), className)}
      {...props}
    />
  );
}

/** A chip that does something rather than filters (more of a list, save the search): dashed. */
export function ChipButton({ className, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button
      data-slot="pad-chip-button"
      variant="outline"
      size="xs"
      className={cn(chipVariants(), "border-dashed text-muted-foreground", className)}
      {...props}
    />
  );
}

/**
 * A chip showing a setting and its value, which opens its choices (the board's columns): solid,
 * as it holds a value rather than offering an action, and the chevron says it opens.
 */
export function ChipSelect({
  label,
  className,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Button
      data-slot="pad-chip-select"
      variant="outline"
      size="xs"
      className={cn(chipVariants(), "max-w-full text-muted-foreground", className)}
      {...props}
    >
      {label}
      <span className="min-w-0 truncate text-foreground">{children}</span>
      <ChevronDownIcon />
    </Button>
  );
}

/**
 * A chip for part of the search that a press takes out (an operator typed in the box): solid, as
 * it is in force, and the cross says what a press does.
 */
export function ChipRemove({ className, children, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button
      data-slot="pad-chip-remove"
      variant="outline"
      size="xs"
      className={cn(chipVariants(), "max-w-full", className)}
      {...props}
    >
      <span className="min-w-0 truncate">{children}</span>
      <XIcon className="text-muted-foreground" />
    </Button>
  );
}
