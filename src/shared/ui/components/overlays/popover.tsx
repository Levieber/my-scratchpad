import type { ComponentProps } from "react";

import {
  Popover as BasePopover,
  PopoverContent as BasePopoverContent,
  PopoverTrigger as BasePopoverTrigger,
} from "@/shared/ui/primitives/popover";

export type PopoverProps = Omit<ComponentProps<typeof BasePopover>, "onOpenChange"> & {
  onOpenChange?: ((open: boolean) => void) | undefined;
};

export function Popover({ onOpenChange, ...props }: PopoverProps) {
  return (
    <BasePopover
      onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}
      {...props}
    />
  );
}

export function PopoverTrigger(props: ComponentProps<typeof BasePopoverTrigger>) {
  return <BasePopoverTrigger data-slot="pad-popover-trigger" {...props} />;
}

export type PopoverContentProps = ComponentProps<typeof BasePopoverContent> & {
  /** What a screen reader calls it: a popover is a dialog, and has no title of its own. */
  "aria-label": string;
};

export function PopoverContent(props: PopoverContentProps) {
  return <BasePopoverContent data-slot="pad-popover-content" {...props} />;
}
