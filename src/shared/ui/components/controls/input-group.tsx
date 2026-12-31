import type { ComponentProps, ReactNode } from "react";

import { Input } from "@/shared/ui/components/controls/text-input";
import { Toggle } from "@/shared/ui/components/controls/toggle";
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

/** Whether a typed number or amount begins with a minus sign. */
export const isNegativeText = (value: string) => value.trimStart().startsWith("-");

/** Flips the leading minus sign of a typed number or amount (`""` ↔ `"-"`, `"10"` ↔ `"-10"`). */
export const toggleSign = (value: string) => {
  const trimmed = value.trimStart();
  return trimmed.startsWith("-") ? trimmed.slice(1).trimStart() : `-${trimmed}`;
};

/**
 * A `±` / `−` toggle inside an `InputGroup` so signed numbers and money amounts keep the
 * `decimal` keypad on mobile while iPhone users (whose decimal keypad has no minus) can still
 * enter negative values.
 */
export function InputGroupSign({
  label,
  negative,
  onToggle,
  disabled = false,
  className,
}: {
  label: string;
  negative: boolean;
  onToggle: () => void;
  disabled?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <Toggle
      type="button"
      value={negative}
      onValueChange={onToggle}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "h-full min-w-9 shrink-0 rounded-none border-0 border-e border-input px-2 first:rounded-s-md",
        className,
      )}
    >
      <span aria-hidden="true">{negative ? "−" : "±"}</span>
    </Toggle>
  );
}

/**
 * A signed number input inside an `InputGroup`: keeps the `decimal` keypad on mobile while a
 * leading `±`/`−` toggle lets iPhone users enter negative values without leaving it.
 */
export function SignedInput({
  label,
  signLabel,
  value,
  onValueChange,
  leading,
  invalid,
  className,
  ...input
}: Omit<
  ComponentProps<typeof Input>,
  "className" | "inputMode" | "type" | "value" | "onValueChange"
> & {
  label: string;
  signLabel: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Optional control before the sign toggle, such as a currency select. */
  leading?: ReactNode;
  invalid?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <InputGroup invalid={invalid || undefined} className={className}>
      {leading}
      <InputGroupSign
        label={signLabel}
        negative={isNegativeText(value)}
        onToggle={() => onValueChange(toggleSign(value))}
      />
      <Input
        aria-label={label}
        inputMode="decimal"
        className={GROUP_INPUT}
        value={value}
        aria-invalid={invalid || undefined}
        onValueChange={onValueChange}
        {...input}
      />
    </InputGroup>
  );
}
