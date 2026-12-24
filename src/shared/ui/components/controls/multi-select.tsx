import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ChipButton } from "@/shared/ui/components/content/chip";
import { Button } from "@/shared/ui/components/controls/button";
import { FIELD_LOOK } from "@/shared/ui/components/controls/input-group";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

import {
  type MultiSelectCoreProps,
  type MultiSelectOption,
  MultiSelectPopover,
  summarizeSelected,
} from "./multi-select-popover";

export type { MultiSelectOption };

export type MultiSelectProps = MultiSelectCoreProps & {
  placeholder?: string | undefined;
  invalid?: boolean | undefined;
};

export type FilterMultiSelectProps = MultiSelectCoreProps & {
  children?: ReactNode | undefined;
};

/**
 * Form-field searchable multi-select list: stays open while multiple options are toggled, keeping
 * the same border, radius, height, invalid, and disabled look as `Input` and `Select`.
 */
export function MultiSelect({
  placeholder = t.shell.select,
  invalid = false,
  disabled = false,
  className,
  ...props
}: MultiSelectProps) {
  const { text, isPlaceholder } = summarizeSelected(props.options, props.value, placeholder);
  return (
    <MultiSelectPopover
      {...props}
      disabled={disabled}
      triggerSlot="pad-multi-select-trigger"
      trigger={
        <Button
          data-disabled={disabled ? "" : undefined}
          variant="outline"
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-label={`${props.label}: ${text}`}
          className={cn(
            "h-9 shrink-0 justify-between gap-1.5 px-2.5 font-normal",
            FIELD_LOOK,
            isPlaceholder && "text-muted-foreground",
            className,
          )}
        />
      }
      triggerContent={
        <>
          <span className="min-w-0 truncate">{text}</span>
          <ChevronDownIcon aria-hidden="true" className="text-muted-foreground" />
        </>
      }
    />
  );
}

/** Toolbar chip searchable multi-select (e.g. `All 62 tags`): stays open while items are toggled. */
export function FilterMultiSelect({
  disabled = false,
  className,
  children,
  ...props
}: FilterMultiSelectProps) {
  return (
    <MultiSelectPopover
      {...props}
      disabled={disabled}
      triggerSlot="pad-chip-button"
      trigger={
        <ChipButton
          disabled={disabled}
          data-disabled={disabled ? "" : undefined}
          className={className}
        />
      }
      triggerContent={children ?? props.label}
    />
  );
}
