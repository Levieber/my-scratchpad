import type { ReactNode } from "react";

import { FieldError, FieldLabel, FieldRoot } from "@/web/components/ui/field";
import { cn } from "@/web/lib/utils";

/**
 * A labelled field in the app's one look: ties the label, the control and the error together
 * (aria-invalid, aria-describedby). `children` is the control, an Input. Stacked; `inline` puts
 * the label before it, for a row of settings; `labelHidden` keeps the label for screen readers.
 */
export function FormField({
  label,
  labelHidden = false,
  error,
  inline = false,
  className,
  children,
}: {
  label: ReactNode;
  labelHidden?: boolean;
  /** Shown under the control, which is marked invalid while there is one. */
  error?: string | undefined;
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
      {children}
      {error && (
        <FieldError match className="basis-full text-xs text-destructive">
          {error}
        </FieldError>
      )}
    </FieldRoot>
  );
}
