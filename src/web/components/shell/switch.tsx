import type { ComponentProps, ReactNode } from "react";

import { FieldLabel, FieldRoot } from "@/web/components/ui/field";
import { Switch as BaseSwitch } from "@/web/components/ui/switch";
import { cn } from "@/web/lib/utils";

type BaseProps = ComponentProps<typeof BaseSwitch>;

export type SwitchProps = Omit<
  BaseProps,
  "checked" | "defaultChecked" | "onCheckedChange" | "value"
> & {
  value?: boolean | undefined;
  defaultValue?: boolean | undefined;
  onValueChange?: ((value: boolean) => void) | undefined;
  /** Optional inline label: wraps the switch in Field so screen readers associate it. */
  label?: ReactNode;
  labelClassName?: string | undefined;
  fieldClassName?: string | undefined;
};

/** A two-state switch (`value`/`onValueChange`, `data-checked`, `data-disabled`). */
export function Switch({
  value,
  defaultValue,
  onValueChange,
  label,
  labelClassName,
  fieldClassName,
  ...props
}: SwitchProps) {
  const control = (
    <BaseSwitch
      data-slot="pad-switch"
      checked={value}
      defaultChecked={defaultValue}
      onCheckedChange={onValueChange ? (next) => onValueChange(next) : undefined}
      {...props}
    />
  );
  if (!label) return control;
  return (
    <FieldRoot className={fieldClassName}>
      <FieldLabel className={cn("flex items-center gap-2 text-sm", labelClassName)}>
        {control}
        {label}
      </FieldLabel>
    </FieldRoot>
  );
}
