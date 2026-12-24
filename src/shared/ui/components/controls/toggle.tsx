import type { ComponentProps } from "react";

import { Toggle as BaseToggle } from "@/shared/ui/primitives/toggle";

type BaseProps = ComponentProps<typeof BaseToggle>;

export type ToggleProps = Omit<
  BaseProps,
  "pressed" | "defaultPressed" | "onPressedChange" | "value"
> & {
  value?: boolean | undefined;
  defaultValue?: boolean | undefined;
  onValueChange?: ((value: boolean) => void) | undefined;
};

/** A single on/off button using the app's `value`/`onValueChange` contract and `data-pressed`. */
export function Toggle({ value, defaultValue, onValueChange, ...props }: ToggleProps) {
  return (
    <BaseToggle
      data-slot="pad-toggle"
      pressed={value}
      defaultPressed={defaultValue}
      onPressedChange={onValueChange ? (next) => onValueChange(next) : undefined}
      {...props}
    />
  );
}
