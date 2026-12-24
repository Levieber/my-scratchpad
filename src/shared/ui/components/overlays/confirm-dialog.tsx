import type { ReactNode } from "react";

import { Button } from "@/shared/ui/components/controls/button";
import { t } from "@/shared/ui/helpers/lang";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/primitives/alert-dialog";

export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string | undefined;
  destructive?: boolean | undefined;
  size?: "sm" | "default" | undefined;
  children?: ReactNode;
  pending?: boolean | undefined;
} & (
  | { onConfirm: () => void; form?: undefined }
  /**
   * The id of a form in `children` that confirming submits. It may be refused, which the dialog has
   * to show, so it stays open until the caller closes it.
   */
  | { form: string; onConfirm?: undefined }
);

/** A modal confirmation (`role="alertdialog"`), asking before a destructive or irreversible step. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = t.common.cancel,
  destructive = false,
  size,
  children,
  pending = false,
  form,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <AlertDialogContent size={size ?? (children ? "default" : "sm")}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <Button
            data-slot="pad-confirm-dialog-action"
            destructive={destructive}
            pending={pending}
            {...(form === undefined
              ? {
                  onClick: () => {
                    onConfirm();
                    onOpenChange(false);
                  },
                }
              : { type: "submit", form })}
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
