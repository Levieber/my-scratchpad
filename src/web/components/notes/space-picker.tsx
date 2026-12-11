import { type ComponentProps, useState } from "react";

import { ChipSelect } from "@/web/components/shell/chip";
import { SingleChoice, SingleChoiceItem } from "@/web/components/shell/choice";
import { ListMessage } from "@/web/components/shell/list-message";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Input } from "@/web/components/shell/text-input";
import { NO_SPACE, type SpaceChoices } from "@/web/lib/groups";
import { matching } from "@/web/lib/listing";

/**
 * The Space track's choices as a list to search, where a track of them would run off the toolbar.
 * Choosing one closes it; the arrow keys choose too, and leave it open to go on.
 */
export function SpacePicker({
  choices: { spaces, none },
  value,
  onValueChange,
}: {
  choices: SpaceChoices;
  /** A Space's id, `none`, or empty for every Space. */
  value: string;
  onValueChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const found = matching(spaces, text, (s) => s.label);
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    setText("");
  };
  const pick = (id: string) => {
    onValueChange(id);
    onOpenChange(false);
  };
  const chosen = spaces.find((s) => s.id === value)?.label ?? (value ? NO_SPACE : "All");
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={<ChipSelect label="Space:" />}>{chosen}</PopoverTrigger>
      <PopoverContent align="start" aria-label="Pick a Space" className="gap-2 p-2">
        <Input
          type="search"
          aria-label="Find a Space"
          placeholder="Find a Space…"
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
            No Space is called “{text.trim()}”.
          </ListMessage>
        )}
        <SingleChoice
          aria-label="Spaces"
          orientation="vertical"
          spacing={0.5}
          className="max-h-72 w-full overflow-y-auto"
          value={value}
          onValueChange={onValueChange}
        >
          <Choice value="" onPick={pick}>
            All spaces
          </Choice>
          {found.map((s) => (
            <Choice key={s.id} value={s.id} onPick={pick}>
              {s.label}
            </Choice>
          ))}
          {none && (
            <Choice value="none" onPick={pick}>
              {NO_SPACE}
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
