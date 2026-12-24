import type { ComponentProps } from "react";

import { cn } from "@/shared/ui/helpers/utils";
import {
  RadioToggle,
  RadioToggleGroup,
  ToggleGroup,
  ToggleGroupItem,
} from "@/shared/ui/primitives/toggle-group";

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

/**
 * A filter track: one choice of several drawn as one muted track whose chosen segment is filled,
 * rather than a row of separately bordered chips (the notes' Kind, Author and Layout). A
 * `SingleChoice` underneath: a radio group, one tab stop, arrow keys inside.
 */
export function Segmented<T extends string = string>({
  className,
  ...props
}: Omit<SingleChoiceProps<T>, "variant" | "size" | "spacing">) {
  return (
    <SingleChoice<T>
      data-slot="pad-segmented"
      spacing={0.5}
      className={cn(
        "flex-none rounded-md bg-muted p-0.5",
        typeof className === "string" ? className : undefined,
      )}
      {...props}
    />
  );
}

/**
 * A segment of a `Segmented` track: text, or an icon with its `aria-label`. `mark` sets one
 * segment apart whether chosen or not, with a dot under it (the view's own layout); its name
 * says so too.
 */
export function SegmentedItem({
  className,
  mark = false,
  children,
  ...props
}: Omit<RadioItemProps, "variant" | "size"> & { mark?: boolean }) {
  return (
    <SingleChoiceItem
      data-slot="pad-segment"
      className={cn(
        "relative h-7 min-w-7 rounded-sm px-2.5 text-caption hover:bg-card max-wide:px-2",
        typeof className === "string" ? className : undefined,
      )}
      {...props}
    >
      {children}
      {mark && (
        <span
          aria-hidden
          data-slot="pad-segment-mark"
          className="pointer-events-none absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary group-aria-checked/toggle:bg-background"
        />
      )}
    </SingleChoiceItem>
  );
}
