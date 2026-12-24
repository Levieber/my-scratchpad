import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/shared/ui/helpers/utils";
import { Checkbox as BaseCheckbox } from "@/shared/ui/primitives/checkbox";
import { FieldLabel, FieldRoot } from "@/shared/ui/primitives/field";

type BaseProps = ComponentProps<typeof BaseCheckbox>;

export type CheckboxProps = Omit<
  BaseProps,
  "checked" | "defaultChecked" | "onCheckedChange" | "value"
> & {
  value?: boolean | undefined;
  defaultValue?: boolean | undefined;
  onValueChange?: ((value: boolean) => void) | undefined;
  /** Optional inline label: wraps the box in the app's Field so screen readers associate it. */
  label?: ReactNode;
  labelClassName?: string | undefined;
  fieldClassName?: string | undefined;
};

/** A checkbox using `value`/`onValueChange`, with optional associated `label`. */
export function Checkbox({
  value,
  defaultValue,
  onValueChange,
  label,
  labelClassName,
  fieldClassName,
  ...props
}: CheckboxProps) {
  const box = (
    <BaseCheckbox
      data-slot="pad-checkbox"
      checked={value}
      defaultChecked={defaultValue}
      onCheckedChange={onValueChange ? (next) => onValueChange(next) : undefined}
      {...props}
    />
  );
  if (!label) return box;
  return (
    <FieldRoot className={fieldClassName}>
      <FieldLabel className={cn("flex items-center gap-2 text-sm", labelClassName)}>
        {box}
        {label}
      </FieldLabel>
    </FieldRoot>
  );
}
