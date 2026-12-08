import { type ComponentProps, createContext, use } from "react";

import {
  Dialog as BaseDialog,
  DialogContent as BaseDialogContent,
  DialogDescription as BaseDialogDescription,
  DialogFooter as BaseDialogFooter,
  DialogHeader as BaseDialogHeader,
  DialogTitle as BaseDialogTitle,
} from "@/web/components/ui/dialog";

const DialogDismissible = createContext(true);

export type DialogProps = Omit<
  ComponentProps<typeof BaseDialog>,
  "disablePointerDismissal" | "onOpenChange"
> & {
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** False for blocking dialogs (e.g. access token) that cannot be escaped or closed outside. */
  dismissible?: boolean | undefined;
};

/** A modal dialog wrapping Base UI's dismissal options behind one `dismissible` prop. */
export function Dialog({ dismissible = true, onOpenChange, children, ...props }: DialogProps) {
  return (
    <DialogDismissible value={dismissible}>
      <BaseDialog
        disablePointerDismissal={!dismissible}
        onOpenChange={
          dismissible ? (onOpenChange ? (next) => onOpenChange(next) : undefined) : () => {}
        }
        {...props}
      >
        {children}
      </BaseDialog>
    </DialogDismissible>
  );
}

export function DialogContent({
  showCloseButton,
  ...props
}: ComponentProps<typeof BaseDialogContent>) {
  const dismissible = use(DialogDismissible);
  return (
    <BaseDialogContent
      data-slot="pad-dialog-content"
      showCloseButton={showCloseButton ?? dismissible}
      {...props}
    />
  );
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
