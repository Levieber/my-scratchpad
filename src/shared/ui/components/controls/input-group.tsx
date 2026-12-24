import type { ComponentProps } from "react";

import { cn } from "@/shared/ui/helpers/utils";

/**
 * The look of a field: the same border, radius, shadow and fill as a text input, so every field
 * on the screen reads as one kind of control.
 */
export const FIELD_LOOK =
  "rounded-md border border-input bg-transparent shadow-xs dark:bg-input/15";

/**
 * A field of several parts, one border around them: an input with a choice at its edge (a
 * currency beside an amount, a type beside a name). The ring shows on the whole when a part has focus.
 */
export function InputGroup({
  className,
  disabled,
  invalid,
  ...props
}: ComponentProps<"div"> & {
  disabled?: boolean | undefined;
  invalid?: boolean | undefined;
}) {
  return (
    <div
      data-slot="pad-input-group"
      data-disabled={disabled ? "" : undefined}
      aria-invalid={invalid || undefined}
      className={cn(
        "flex h-9 w-full min-w-0 items-center text-base transition-[color,border-color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring has-aria-invalid:border-destructive has-aria-invalid:focus-within:ring-destructive dark:has-aria-invalid:focus-within:ring-destructive has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 aria-invalid:border-destructive aria-invalid:focus-within:ring-destructive dark:aria-invalid:focus-within:ring-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-disabled:opacity-50 dark:has-aria-invalid:ring-destructive/40 dark:aria-invalid:ring-destructive/40",
        FIELD_LOOK,
        className,
      )}
      {...props}
    />
  );
}

/** The input inside an `InputGroup`: its border and ring are the group's. */
export const GROUP_INPUT =
  "h-full min-w-0 flex-1 border-0 bg-transparent shadow-none ring-0 focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent";
