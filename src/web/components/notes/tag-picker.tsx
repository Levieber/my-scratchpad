import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { ChipButton } from "@/web/components/shell/chip";
import { MultiChoice, MultiChoiceItem } from "@/web/components/shell/choice";
import { ListMessage } from "@/web/components/shell/list-message";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Input } from "@/web/components/shell/text-input";
import { useTags } from "@/web/hooks/notes.hook";
import { useTagFilter } from "@/web/hooks/tag-filter.hook";
import { matchTags } from "@/web/lib/listing";

/**
 * Every tag, most used first, found by typing: a long tail of tags is a list to search, not a wall
 * of chips. Stays open while tags are picked, so several combine.
 */
export function TagPicker() {
  const tags = useTags();
  const { selected, onValueChange } = useTagFilter();
  const [text, setText] = useState("");
  const found = matchTags(tags, text);
  return (
    <Popover onOpenChange={() => setText("")}>
      <PopoverTrigger render={<ChipButton />}>All {tags.length} tags</PopoverTrigger>
      <PopoverContent align="start" aria-label="Pick tags" className="gap-2 p-2">
        <Input
          type="search"
          aria-label="Find a tag"
          placeholder="Find a tag…"
          value={text}
          onValueChange={setText}
        />
        {found.length === 0 ? (
          <ListMessage render={<output />} className="block px-2 py-1.5">
            No tag holds “{text.trim()}”.
          </ListMessage>
        ) : (
          <MultiChoice
            aria-label="All tags"
            orientation="vertical"
            spacing={0.5}
            className="max-h-72 w-full overflow-y-auto"
            value={selected}
            onValueChange={onValueChange}
          >
            {found.map((t) => (
              <MultiChoiceItem
                key={t.tag}
                value={t.tag}
                size="sm"
                className="w-full justify-start gap-2 font-normal"
              >
                <CheckIcon className="invisible group-data-pressed/choice:visible" />
                <span className="min-w-0 flex-1 truncate text-left">#{t.tag}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{t.count}</span>
              </MultiChoiceItem>
            ))}
          </MultiChoice>
        )}
      </PopoverContent>
    </Popover>
  );
}
