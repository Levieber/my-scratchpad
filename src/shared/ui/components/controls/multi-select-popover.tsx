import { CheckIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useState } from "react";

import { matching } from "@/modules/notes/ui/helpers/listing";
import { MultiChoice, MultiChoiceItem } from "@/shared/ui/components/controls/choice";
import { type SelectSearch } from "@/shared/ui/components/controls/select";
import { Input } from "@/shared/ui/components/controls/text-input";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import { t } from "@/shared/ui/helpers/lang";

export type MultiSelectOption = {
  value: string;
  label: string;
  /** Extra searchable text when it differs from `label`. */
  keywords?: string | undefined;
  /** Quiet trailing figure (e.g. usage count). */
  meta?: string | number | undefined;
  disabled?: boolean | undefined;
};

export type MultiSelectCoreProps = {
  label: string;
  popupLabel?: string | undefined;
  listLabel?: string | undefined;
  options: readonly MultiSelectOption[];
  value: readonly string[];
  onValueChange: (next: string[]) => void;
  search?: SelectSearch | undefined;
  /** Optional custom query matcher; defaults to case-insensitive prefix-first substring search. */
  filter?:
    | ((options: readonly MultiSelectOption[], query: string) => readonly MultiSelectOption[])
    | undefined;
  emptyListMessage?: string | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
};

export function summarizeSelected(
  options: readonly MultiSelectOption[],
  value: readonly string[],
  placeholder: string,
) {
  if (value.length === 0) return { text: placeholder, isPlaceholder: true };
  const chosen = options.filter((o) => value.includes(o.value)).map((o) => o.label);
  if (chosen.length === 0) return { text: t.shell.selected(value.length), isPlaceholder: false };
  if (chosen.length <= 2) return { text: chosen.join(", "), isPlaceholder: false };
  return { text: `${chosen[0]}, ${chosen[1]} +${chosen.length - 2}`, isPlaceholder: false };
}

/**
 * The searchable list a multi-select opens onto, with the same look wherever it is placed (a
 * popover of its own, or a tab of a larger one). It keeps its query while it is on screen.
 */
export function MultiSelectList({
  label,
  listLabel,
  options,
  value,
  onValueChange,
  search,
  filter,
  emptyListMessage = t.shell.noOptions,
}: Omit<MultiSelectCoreProps, "popupLabel" | "disabled" | "className">) {
  const [query, setQuery] = useState("");
  const found = !search
    ? options
    : filter
      ? filter(options, query)
      : matching(options, query, (o) => o.keywords ?? o.label);
  return (
    <>
      {search && (
        <Input
          data-slot="pad-multi-select-search"
          type="search"
          aria-label={search.label}
          placeholder={search.placeholder ?? `${search.label}…`}
          value={query}
          onValueChange={setQuery}
        />
      )}
      {found.length === 0 ? (
        <ListMessage render={<output />} className="block px-2 py-1.5">
          {search && query.trim() ? `${search.empty} “${query.trim()}”.` : emptyListMessage}
        </ListMessage>
      ) : (
        <MultiChoice
          data-slot="pad-multi-select-list"
          aria-label={listLabel ?? label}
          orientation="vertical"
          spacing={0.5}
          className="max-h-72 w-full overflow-y-auto"
          value={[...value]}
          onValueChange={onValueChange}
        >
          {found.map((o) => (
            <MultiChoiceItem
              key={o.value}
              data-slot="pad-multi-select-option"
              value={o.value}
              disabled={o.disabled}
              size="sm"
              // No transition: an animated ring trails behind the arrow keys.
              className="w-full justify-start gap-2 font-normal transition-none"
            >
              <CheckIcon
                aria-hidden="true"
                className="invisible group-data-pressed/choice:visible"
              />
              <span className="min-w-0 flex-1 truncate text-left">{o.label}</span>
              {o.meta !== undefined && (
                <span className="text-xs text-muted-foreground tabular-nums">{o.meta}</span>
              )}
            </MultiChoiceItem>
          ))}
        </MultiChoice>
      )}
    </>
  );
}

export function MultiSelectPopover({
  label,
  popupLabel,
  disabled = false,
  trigger,
  triggerSlot,
  triggerContent,
  ...list
}: MultiSelectCoreProps & {
  trigger: ReactElement;
  triggerSlot: string;
  triggerContent: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open && !disabled}
      onOpenChange={(next) => {
        if (!disabled) setOpen(next);
      }}
    >
      <PopoverTrigger data-slot={triggerSlot} disabled={disabled} render={trigger}>
        {triggerContent}
      </PopoverTrigger>
      <PopoverContent
        data-slot="pad-multi-select-content"
        align="start"
        aria-label={popupLabel ?? label}
        className="gap-2 p-2"
      >
        <MultiSelectList label={label} {...list} />
      </PopoverContent>
    </Popover>
  );
}
