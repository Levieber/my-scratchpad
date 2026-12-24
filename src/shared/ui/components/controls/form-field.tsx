import { createContext, type ReactNode } from "react";

import { cn } from "@/shared/ui/helpers/utils";
import { FieldDescription, FieldError, FieldLabel, FieldRoot } from "@/shared/ui/primitives/field";

/** Whether a control is in a labelled field, which a plain `<textarea>` can't tell by itself. */
export const InFormField = createContext(false);

/**
 * A labelled field in the app's one look: ties the label, the control, an optional rule hint,
 * and the error together (aria-invalid, aria-describedby). `children` is the control, an Input.
 * Stacked; `inline` puts the label before it, for a row of settings; `labelHidden` keeps the
 * label for screen readers.
 */
export function FormField({
  label,
  labelHidden = false,
  hint,
  error,
  inline = false,
  className,
  children,
}: {
  label: ReactNode;
  labelHidden?: boolean;
  /** Rules or helper text shown under the control, always wired via aria-describedby. */
  hint?: ReactNode;
  /** Shown under the control, which is marked invalid while there is one. */
  error?: ReactNode;
  inline?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <FieldRoot
      invalid={Boolean(error)}
      className={cn(
        inline ? "flex flex-wrap items-center gap-x-1.5 gap-y-1" : "flex flex-col gap-1.5",
        className,
      )}
    >
      <FieldLabel className={labelHidden ? "sr-only" : "text-xs font-medium text-muted-foreground"}>
        {label}
      </FieldLabel>
      <InFormField value>{children}</InFormField>
      {hint && (
        <FieldDescription className={cn("text-xs text-muted-foreground", inline && "basis-full")}>
          {hint}
        </FieldDescription>
      )}
      {error && (
        <FieldError match className={cn("text-xs text-destructive", inline && "basis-full")}>
          {error}
        </FieldError>
      )}
    </FieldRoot>
  );
}
