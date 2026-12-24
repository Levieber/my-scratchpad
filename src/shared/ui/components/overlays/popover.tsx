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
  /** Required accessible name for the popover dialog (docs/design-components.md). */
  "aria-label": string;
};

export function PopoverContent(props: PopoverContentProps) {
  return <BasePopoverContent data-slot="pad-popover-content" {...props} />;
}
