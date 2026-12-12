import { type RefObject, useCallback } from "react";

import { Popover, PopoverContent } from "@/web/components/shell/popover";
import { caretRect } from "@/web/lib/caret";
import { cn } from "@/web/lib/utils";

/** The id of an option, for the textarea's `aria-activedescendant`. */
export const caretOptionId = (listId: string, index: number) => `${listId}-${index}`;

/**
 * Suggestions for what is being typed in a textarea: a list under the line of the character at
 * `from`, or over it when there is no room below. Focus and keys stay the textarea's, which says
 * which option is lit (`active`).
 */
export function CaretList<Item extends { id: string }>({
  id,
  label,
  textarea,
  from,
  scrolled,
  items,
  itemLabel,
  active,
  onPick,
}: {
  id: string;
  label: string;
  textarea: RefObject<HTMLTextAreaElement | null>;
  from: number;
  /** How far the textarea is scrolled: a change moves the list with its line. */
  scrolled: number;
  items: readonly Item[];
  itemLabel: (item: Item) => string;
  active: number;
  onPick: (item: Item) => void;
}) {
  // A new anchor is what has the list measured again.
  const anchor = useCallback(() => {
    const el = textarea.current;
    return el && { contextElement: el, getBoundingClientRect: () => caretRect(el, from, scrolled) };
  }, [textarea, from, scrolled]);
  const lit = useCallback(
    (el: HTMLButtonElement | null) => el?.scrollIntoView({ block: "nearest" }),
    [],
  );

  return (
    <Popover open>
      <PopoverContent
        anchor={anchor}
        align="start"
        initialFocus={false}
        finalFocus={false}
        // The popup is the list itself, not a dialog around one.
        id={id}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <select> and <datalist> can't follow a textarea's caret
        role="listbox"
        aria-label={label}
        className="max-h-[min(--spacing(64),var(--available-height))] gap-0 overflow-y-auto overscroll-contain p-1"
        // The textarea keeps focus, and with it the cursor the pick is written at.
        onMouseDown={(e) => e.preventDefault()}
      >
        {items.map((item, i) => (
          <button
            type="button"
            key={item.id}
            id={caretOptionId(id, i)}
            ref={i === active ? lit : undefined}
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <option> lives only in a <select> or <datalist>
            role="option"
            tabIndex={-1}
            aria-selected={i === active}
            onClick={() => onPick(item)}
            className={cn(
              "flex min-h-8 w-full cursor-default text-left items-center rounded-sm px-2 py-1.5 select-none",
              i === active && "bg-accent text-accent-foreground",
            )}
          >
            <span className="truncate">{itemLabel(item)}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
