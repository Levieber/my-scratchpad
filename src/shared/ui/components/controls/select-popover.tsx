import { type ComponentProps, type ReactElement, type ReactNode, useState } from "react";

import { matching } from "@/modules/notes/ui/helpers/listing";
import { SingleChoice, SingleChoiceItem } from "@/shared/ui/components/controls/choice";
import { Input } from "@/shared/ui/components/controls/text-input";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import { t } from "@/shared/ui/helpers/lang";

export type SelectOption = {
  value: string;
  label: string;
  /** Extra searchable text when it differs from `label`. */
  keywords?: string | undefined;
  disabled?: boolean | undefined;
};

export type SelectSearch = {
  /** Accessible name for the search input (also used for the default placeholder). */
  label: string;
  placeholder?: string | undefined;
  /** Prefix before the unmatched query: e.g. `"No Space is called"`. */
  empty: string;
};

export type SelectCoreProps = {
  /** Accessible name for the control (and prefix for the trigger's accessible name). */
  label: string;
  /** Accessible name for the popup dialog; defaults to `label`. */
  popupLabel?: string | undefined;
  /** Accessible name for the options radio group; defaults to `label`. */
  listLabel?: string | undefined;
  options: readonly SelectOption[];
  /** Leading option mapping to `value=""` (e.g. `"All spaces"` or `"Automatic"`). */
  allOption?: { label: string; triggerLabel?: string | undefined } | undefined;
  /** Trailing option kept visible regardless of search query (e.g. `"No space"`). */
  pinnedOption?: SelectOption | undefined;
  value: string;
  onValueChange: (next: string) => void;
  /** When set, shows a search box above the options; omit for compact selects. */
  search?: SelectSearch | undefined;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  className?: string | undefined;
};

export function chosenLabel(
  props: Pick<SelectCoreProps, "options" | "allOption" | "pinnedOption" | "value" | "placeholder">,
) {
  const all = props.pinnedOption ? [...props.options, props.pinnedOption] : props.options;
  const hit = all.find((o) => o.value === props.value);
  if (hit) return { text: hit.label, isPlaceholder: false };
  if (props.allOption) {
    return { text: props.allOption.triggerLabel ?? t.common.all, isPlaceholder: false };
  }
  return { text: props.placeholder ?? t.shell.select, isPlaceholder: true };
}

export function SelectPopover({
  label,
  popupLabel,
  listLabel,
  options,
  allOption,
  pinnedOption,
  value,
  onValueChange,
  search,
  disabled = false,
  trigger,
  triggerSlot,
  triggerContent,
}: SelectCoreProps & {
  trigger: ReactElement;
  triggerSlot: string;
  triggerContent: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const found = search ? matching(options, query, (o) => o.keywords ?? o.label) : options;

  const onOpenChange = (next: boolean) => {
    if (disabled) return;
    setOpen(next);
    setQuery("");
  };

  const pick = (next: string) => {
    onValueChange(next);
    onOpenChange(false);
  };

  return (
    <Popover open={open && !disabled} onOpenChange={onOpenChange}>
      <PopoverTrigger data-slot={triggerSlot} disabled={disabled} render={trigger}>
        {triggerContent}
      </PopoverTrigger>
      <PopoverContent
        data-slot="pad-select-content"
        align="start"
        aria-label={popupLabel ?? label}
        className="gap-2 p-2"
      >
        {search && (
          <Input
            data-slot="pad-select-search"
            type="search"
            aria-label={search.label}
            placeholder={search.placeholder ?? `${search.label}…`}
            value={query}
            onValueChange={setQuery}
            onKeyDown={(e) => {
              const first = found.find((o) => !o.disabled);
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && query.trim() && first) pick(first.value);
            }}
          />
        )}
        {found.length === 0 && (query.trim() || (!allOption && !pinnedOption)) && (
          <ListMessage render={<output />} className="block px-2 py-1.5">
            {search && query.trim()
              ? t.shell.emptySearch(search.empty, query.trim())
              : t.shell.noOptions}
          </ListMessage>
        )}
        <SingleChoice
          data-slot="pad-select-list"
          aria-label={listLabel ?? label}
          orientation="vertical"
          spacing={0.5}
          className="max-h-72 w-full overflow-y-auto"
          value={value}
          onValueChange={onValueChange}
        >
          {allOption !== undefined && (
            <SelectItem value="" onPick={pick}>
              {allOption.label}
            </SelectItem>
          )}
          {found.map((o) => (
            <SelectItem key={o.value} value={o.value} disabled={o.disabled} onPick={pick}>
              {o.label}
            </SelectItem>
          ))}
          {pinnedOption && (
            <SelectItem value={pinnedOption.value} disabled={pinnedOption.disabled} onPick={pick}>
              {pinnedOption.label}
            </SelectItem>
          )}
        </SingleChoice>
      </PopoverContent>
    </Popover>
  );
}

function SelectItem({
  value,
  disabled,
  onPick,
  children,
}: Pick<ComponentProps<typeof SingleChoiceItem>, "children" | "disabled"> & {
  value: string;
  onPick: (value: string) => void;
}) {
  return (
    <SingleChoiceItem
      data-slot="pad-select-option"
      value={value}
      disabled={disabled}
      size="sm"
      // No transition: an animated ring trails behind the arrow keys.
      className="w-full justify-start font-normal transition-none"
      onClick={() => {
        if (!disabled) onPick(value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !disabled) onPick(value);
      }}
    >
      <span className="min-w-0 truncate">{children}</span>
    </SingleChoiceItem>
  );
}
