import type { ComponentProps } from "react";

import {
  Dialog as BaseDialog,
  DialogContent as BaseDialogContent,
  DialogDescription as BaseDialogDescription,
  DialogFooter as BaseDialogFooter,
  DialogHeader as BaseDialogHeader,
  DialogTitle as BaseDialogTitle,
} from "@/shared/ui/primitives/dialog";

export type DialogProps = Omit<ComponentProps<typeof BaseDialog>, "onOpenChange"> & {
  onOpenChange?: ((open: boolean) => void) | undefined;
};

/** A modal dialog: `onOpenChange` is told only whether it is open. */
export function Dialog({ onOpenChange, ...props }: DialogProps) {
  return (
    <BaseDialog onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined} {...props} />
  );
}

export function DialogContent(props: ComponentProps<typeof BaseDialogContent>) {
  return <BaseDialogContent data-slot="pad-dialog-content" {...props} />;
}

export function DialogHeader(props: ComponentProps<typeof BaseDialogHeader>) {
  return <BaseDialogHeader data-slot="pad-dialog-header" {...props} />;
}

export function DialogTitle(props: ComponentProps<typeof BaseDialogTitle>) {
  return <BaseDialogTitle data-slot="pad-dialog-title" {...props} />;
}

export function DialogDescription(props: ComponentProps<typeof BaseDialogDescription>) {
  return <BaseDialogDescription data-slot="pad-dialog-description" {...props} />;
}

export function DialogFooter(props: ComponentProps<typeof BaseDialogFooter>) {
  return <BaseDialogFooter data-slot="pad-dialog-footer" {...props} />;
}
