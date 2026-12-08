import type { ComponentProps } from "react";

import {
  RadioToggle,
  RadioToggleGroup,
  ToggleGroup,
  ToggleGroupItem,
} from "@/web/components/ui/toggle-group";
import { cn } from "@/web/lib/utils";

type RadioGroupProps = ComponentProps<typeof RadioToggleGroup>;
type RadioItemProps = ComponentProps<typeof RadioToggle>;
type MultiGroupProps = ComponentProps<typeof ToggleGroup>;
type MultiItemProps = ComponentProps<typeof ToggleGroupItem>;

export type SingleChoiceProps<T extends string = string> = Omit<
  RadioGroupProps,
  "value" | "defaultValue" | "onValueChange"
> & {
  value?: T | undefined;
  defaultValue?: T | undefined;
  onValueChange?: ((value: T) => void) | undefined;
};

/**
 * One choice of several, always one selected (a radio group: one tab stop, arrow keys inside).
 * Absorbs Base UI's `unknown` value type so callers receive a string value directly.
 */
export function SingleChoice<T extends string = string>({
  value,
  defaultValue,
  onValueChange,
  ...props
}: SingleChoiceProps<T>) {
  return (
    <RadioToggleGroup
      data-slot="pad-choice-group"
      value={value}
      defaultValue={defaultValue}
      onValueChange={
        onValueChange
          ? (next) => {
              if (typeof next === "string") onValueChange(next as T);
            }
          : undefined
      }
      {...props}
    />
  );
}

export function SingleChoiceItem(props: RadioItemProps) {
  return <RadioToggle data-slot="pad-choice-item" {...props} />;
}

export type MultiChoiceProps = Omit<
  MultiGroupProps,
  "multiple" | "value" | "defaultValue" | "onValueChange"
> & {
  value?: string[] | undefined;
  defaultValue?: string[] | undefined;
  onValueChange?: ((value: string[]) => void) | undefined;
};

/** Zero or more choices of several (one tab stop, arrow keys inside). */
export function MultiChoice({ value, defaultValue, onValueChange, ...props }: MultiChoiceProps) {
  return (
    <ToggleGroup
      data-slot="pad-choice-group"
      multiple
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange ? (next) => onValueChange(next.map(String)) : undefined}
      {...props}
    />
  );
}

export function MultiChoiceItem({ className, ...props }: MultiItemProps) {
  return (
    <ToggleGroupItem
      data-slot="pad-choice-item"
      className={cn("group/choice", typeof className === "string" ? className : undefined)}
      {...props}
    />
  );
}
