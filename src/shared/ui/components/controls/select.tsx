import { ChevronDownIcon } from "lucide-react";

import { ChipSelect } from "@/shared/ui/components/content/chip";
import { Button } from "@/shared/ui/components/controls/button";
import { FIELD_LOOK } from "@/shared/ui/components/controls/input-group";
import { cn } from "@/shared/ui/helpers/utils";

import {
  chosenLabel,
  type SelectCoreProps,
  type SelectOption,
  SelectPopover,
  type SelectSearch,
} from "./select-popover";

export type { SelectOption, SelectSearch };

export type SelectProps = SelectCoreProps & {
  invalid?: boolean | undefined;
};

export type InputGroupSelectProps = Omit<SelectCoreProps, "allOption" | "pinnedOption">;

export type FilterSelectProps = SelectCoreProps;

/**
 * Form-field single select (compact when `search` is omitted, searchable when `search` is given).
 * Keeps the same border, radius, height, invalid, and disabled treatment as `Input`.
 */
export function Select({ invalid = false, disabled = false, className, ...props }: SelectProps) {
  const { text, isPlaceholder } = chosenLabel(props);
  return (
    <SelectPopover
      {...props}
      disabled={disabled}
      triggerSlot="pad-select-trigger"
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

/** Leading/edge single select inside an `InputGroup` (e.g. currency beside a money amount). */
export function InputGroupSelect({ disabled = false, className, ...props }: InputGroupSelectProps) {
  const { text } = chosenLabel(props);
  return (
    <SelectPopover
      {...props}
      disabled={disabled}
      triggerSlot="pad-select-trigger"
      trigger={
        <Button
          data-disabled={disabled ? "" : undefined}
          variant="ghost"
          size="sm"
          disabled={disabled}
          aria-label={`${props.label}: ${text}`}
          className={cn(
            "h-full shrink-0 gap-1 rounded-none border-0 border-e border-input px-2.5 font-normal text-muted-foreground",
            className,
          )}
        />
      }
      triggerContent={
        <>
          <span className="min-w-0 truncate">{text}</span>
          <ChevronDownIcon aria-hidden="true" />
        </>
      }
    />
  );
}

/** Toolbar filter chip single select (`Space: Engineering ⌄`, `Agent: All ⌄`, `Note: All ⌄`). */
export function FilterSelect({ disabled = false, className, ...props }: FilterSelectProps) {
  const { text } = chosenLabel(props);
  return (
    <SelectPopover
      {...props}
      disabled={disabled}
      triggerSlot="pad-chip-select"
      trigger={
        <ChipSelect
          label={props.label}
          disabled={disabled}
          data-disabled={disabled ? "" : undefined}
          className={className}
        />
      }
      triggerContent={text}
    />
  );
}
