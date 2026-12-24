import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/shared/ui/helpers/utils";
import { toggleVariants } from "@/shared/ui/primitives/toggle";

type GroupLook = VariantProps<typeof toggleVariants> & {
  spacing?: number | undefined;
  orientation?: "horizontal" | "vertical" | undefined;
};

const ToggleGroupContext = React.createContext<GroupLook>({
  size: "default",
  variant: "default",
  spacing: 2,
  orientation: "horizontal",
});

const GROUP =
  "group/toggle-group flex w-fit flex-row items-center gap-[--spacing(var(--gap))] rounded-md data-[spacing=0]:data-[variant=outline]:shadow-xs data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch";

const ITEM =
  "shrink-0 group-data-[spacing=0]/toggle-group:rounded-none group-data-[spacing=0]/toggle-group:px-2 group-data-[spacing=0]/toggle-group:shadow-none focus:z-10 focus-visible:z-10 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-end]:pr-1.5 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-start]:pl-1.5 group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-md group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-md group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-md group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-md group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:border-l-0 group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:border-t-0 group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-l group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-t";

/** What a group of either kind draws around its items, and tells them. */
function groupLook({
  variant,
  size,
  spacing = 2,
  orientation = "horizontal",
  className,
}: GroupLook & { className?: unknown }) {
  return {
    "data-slot": "pad-choice-group",
    "data-variant": variant,
    "data-size": size,
    "data-spacing": spacing,
    "data-orientation": orientation,
    style: { "--gap": spacing } as React.CSSProperties,
    className: cn(GROUP, typeof className === "string" ? className : undefined),
    context: { variant, size, spacing, orientation },
  };
}

/** An item's look, the group's before its own. */
function useItemLook({
  variant = "default",
  size = "default",
  className,
}: VariantProps<typeof toggleVariants> & { className?: unknown }) {
  const context = React.useContext(ToggleGroupContext);
  const look = { variant: context.variant || variant, size: context.size || size };
  return {
    "data-slot": "pad-choice-item",
    "data-variant": look.variant,
    "data-size": look.size,
    "data-spacing": context.spacing,
    className: cn(
      ITEM,
      toggleVariants(look),
      typeof className === "string" ? className : undefined,
    ),
  };
}

function ToggleGroup({
  className,
  variant,
  size,
  spacing,
  orientation,
  children,
  ...props
}: ToggleGroupPrimitive.Props & GroupLook) {
  const { context, ...look } = groupLook({ variant, size, spacing, orientation, className });
  return (
    <ToggleGroupPrimitive {...look} {...props}>
      <ToggleGroupContext value={context}>{children}</ToggleGroupContext>
    </ToggleGroupPrimitive>
  );
}

function ToggleGroupItem({
  className,
  variant,
  size,
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return <TogglePrimitive {...useItemLook({ variant, size, className })} {...props} />;
}

/**
 * A ToggleGroup where one item is always chosen (a theme, a layout): a radio group, so a screen
 * reader says it is one choice of several, with Toggle's look.
 */
function RadioToggleGroup({
  className,
  variant,
  size,
  spacing,
  orientation,
  children,
  ...props
}: RadioGroupPrimitive.Props & GroupLook) {
  const { context, ...look } = groupLook({ variant, size, spacing, orientation, className });
  return (
    <RadioGroupPrimitive {...look} aria-orientation={context.orientation} {...props}>
      <ToggleGroupContext value={context}>{children}</ToggleGroupContext>
    </RadioGroupPrimitive>
  );
}

function RadioToggle({
  className,
  variant,
  size,
  ...props
}: RadioPrimitive.Root.Props & VariantProps<typeof toggleVariants>) {
  return <RadioPrimitive.Root {...useItemLook({ variant, size, className })} {...props} />;
}

export { RadioToggle, RadioToggleGroup, ToggleGroup, ToggleGroupItem };
