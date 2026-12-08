import type { ComponentProps, ReactNode } from "react";

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@/web/components/ui/autocomplete";

export type ComboboxReason = "item-press" | "input";

export type ComboboxProps<Item> = {
  items: readonly Item[];
  itemToStringValue: (item: Item) => string;
  value?: string | undefined;
  defaultValue?: string | undefined;
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean, reason: ComboboxReason) => void) | undefined;
  onValueChange?:
    | ((value: string, details: { reason: ComboboxReason; selectionStart: number | null }) => void)
    | undefined;
  children: ReactNode;
};

/**
 * A text input with a suggestion list (`role="combobox"`), keeping typing and Enter in the input
 * until an arrow key highlights an item. Translates Base UI's event details into the app's shape.
 */
export function Combobox<Item>({
  items,
  itemToStringValue,
  value,
  defaultValue,
  open,
  onOpenChange,
  onValueChange,
  children,
}: ComboboxProps<Item>) {
  return (
    <Autocomplete
      mode="none"
      items={items}
      itemToStringValue={itemToStringValue}
      value={value}
      defaultValue={defaultValue}
      open={open}
      onOpenChange={
        onOpenChange
          ? (next, details) =>
              onOpenChange(next, details.reason === "item-press" ? "item-press" : "input")
          : undefined
      }
      onValueChange={
        onValueChange
          ? (next, details) => {
              const reason: ComboboxReason =
                details.reason === "item-press" ? "item-press" : "input";
              const target = details.event?.target;
              const selectionStart =
                target instanceof HTMLInputElement ? (target.selectionStart ?? next.length) : null;
              onValueChange(next, { reason, selectionStart });
            }
          : undefined
      }
    >
      {children}
    </Autocomplete>
  );
}

export function ComboboxInput(props: ComponentProps<typeof AutocompleteInput>) {
  return <AutocompleteInput data-slot="pad-combobox-input" {...props} />;
}

export function ComboboxContent(props: ComponentProps<typeof AutocompleteContent>) {
  return <AutocompleteContent data-slot="pad-combobox-content" {...props} />;
}

export function ComboboxList(props: ComponentProps<typeof AutocompleteList>) {
  return <AutocompleteList data-slot="pad-combobox-list" {...props} />;
}

export function ComboboxItem(props: ComponentProps<typeof AutocompleteItem>) {
  return <AutocompleteItem data-slot="pad-combobox-item" {...props} />;
}
