import { ChevronDownIcon } from "lucide-react";
import { type ComponentProps, useState } from "react";

import { Button } from "@/web/components/shell/button";
import { ChipSelect } from "@/web/components/shell/chip";
import { SingleChoice, SingleChoiceItem } from "@/web/components/shell/choice";
import { FIELD_LOOK } from "@/web/components/shell/input-group";
import { ListMessage } from "@/web/components/shell/list-message";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Input } from "@/web/components/shell/text-input";
import { matching } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

/** What a picker calls what it picks: "Space:", "Pick a Space", "Find a Space"… */
export type PickerWords = {
  label: string;
  pick: string;
  find: string;
  /** The list's own name. */
  list: string;
  /** Its first choice, for picking none in particular; without it every choice is one of the list. */
  all?: string;
  /** What the chip says while all is chosen; "All" without it. */
  chosenAll?: string;
  /** Before the name nothing is called: "No Space is called". */
  missing: string;
};

type PickerChoice = {
  id: string;
  label: string;
  /** What a search looks in, when it is more than the label. */
  find?: string;
};

/**
 * A filter track's choices as a list to search, where a track of them would run off the toolbar.
 * Choosing one closes it; the arrow keys choose too, and leave it open to go on.
 */
export function ChoicePicker({
  words,
  choices,
  last,
  value,
  onValueChange,
  variant = "chip",
}: {
  words: PickerWords;
  choices: readonly PickerChoice[];
  /** A choice that stays at the end whatever is searched for. */
  last?: PickerChoice | undefined;
  /** A choice's id, or empty for all of them. */
  value: string;
  onValueChange: (next: string) => void;
  /** A chip of its own, a select with a field's border beside an input, or the edge of an `InputGroup`. */
  variant?: "chip" | "field" | "addon";
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const found = matching(choices, text, (c) => c.find ?? c.label);
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    setText("");
  };
  const pick = (id: string) => {
    onValueChange(id);
    onOpenChange(false);
  };
  const chosen =
    [...choices, ...(last ? [last] : [])].find((c) => c.id === value)?.label ??
    words.chosenAll ??
    "All";
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          variant === "field" ? (
            <Button
              variant="outline"
              className={cn(
                "h-9 shrink-0 gap-1.5 px-2.5 font-normal text-muted-foreground",
                FIELD_LOOK,
              )}
              aria-label={`${words.label}: ${chosen}`}
            />
          ) : variant === "addon" ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-full shrink-0 rounded-none border-0 border-e border-input px-2.5 font-normal text-muted-foreground"
              aria-label={`${words.label}: ${chosen}`}
            />
          ) : (
            <ChipSelect label={words.label} />
          )
        }
      >
        {chosen}
        {variant !== "chip" && <ChevronDownIcon aria-hidden="true" />}
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={words.pick} className="gap-2 p-2">
        <Input
          type="search"
          aria-label={words.find}
          placeholder={`${words.find}…`}
          value={text}
          onValueChange={setText}
          onKeyDown={(e) => {
            const [first] = found;
            // While an IME composes, Enter takes what it offers.
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" && text.trim() && first) pick(first.id);
          }}
        />
        {found.length === 0 && (
          <ListMessage render={<output />} className="block px-2 py-1.5">
            {words.missing} “{text.trim()}”.
          </ListMessage>
        )}
        <SingleChoice
          aria-label={words.list}
          orientation="vertical"
          spacing={0.5}
          className="max-h-72 w-full overflow-y-auto"
          value={value}
          onValueChange={onValueChange}
        >
          {words.all !== undefined && (
            <Choice value="" onPick={pick}>
              {words.all}
            </Choice>
          )}
          {found.map((c) => (
            <Choice key={c.id} value={c.id} onPick={pick}>
              {c.label}
            </Choice>
          ))}
          {last && (
            <Choice value={last.id} onPick={pick}>
              {last.label}
            </Choice>
          )}
        </SingleChoice>
      </PopoverContent>
    </Popover>
  );
}

/** A choice pressed, or under Enter, is the one wanted; an arrow key only passing by isn't. */
function Choice({
  value,
  onPick,
  children,
}: Pick<ComponentProps<typeof SingleChoiceItem>, "children"> & {
  value: string;
  onPick: (value: string) => void;
}) {
  return (
    <SingleChoiceItem
      value={value}
      size="sm"
      className="w-full justify-start font-normal"
      onClick={() => onPick(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onPick(value);
      }}
    >
      <span className="min-w-0 truncate">{children}</span>
    </SingleChoiceItem>
  );
}
