import { type ReactNode, type RefObject, useCallback, useMemo } from "react";

import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Popover, PopoverContent } from "@/shared/ui/components/overlays/popover";
import { caretRect } from "@/shared/ui/helpers/caret";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/** The id of an option, for the textarea's `aria-activedescendant`. */
export const caretOptionId = (listId: string, index: number) => `${listId}-${index}`;

/** The id of the optional footer action, when highlighted via keyboard navigation. */
export const caretFooterId = (listId: string) => `${listId}-footer`;

/** Resolves the active descendant id for a `CaretList`, or undefined when nothing is highlighted. */
export function caretActiveId(
  listId: string,
  active: number,
  itemCount: number,
  hasFooter = false,
): string | undefined {
  if (itemCount > 0 && active >= 0 && active < itemCount) return caretOptionId(listId, active);
  if (hasFooter && active === itemCount) return caretFooterId(listId);
  return undefined;
}

export type CaretListOption = {
  id: string;
  label: string;
  /** Optional secondary/meta line below the label (e.g. Space/parent, tags, command description). */
  secondary?: ReactNode | undefined;
  /** Optional leading icon slot (e.g. slash command icon). */
  icon?: ReactNode | undefined;
  /** Optional trailing badge/shortcut slot. */
  badge?: ReactNode | undefined;
};

export type CaretListFooter = {
  label: string;
  icon?: ReactNode | undefined;
  onAction: () => void;
};

export type CaretListProps<Item extends CaretListOption> = {
  id: string;
  label: string;
  textarea: RefObject<HTMLTextAreaElement | null>;
  from: number;
  /** How far the textarea is scrolled: a change moves the list with its line. */
  scrolled: number;
  items: readonly Item[];
  active: number;
  onPick: (item: Item) => void;
  /** Shown when `items` is empty (e.g. "No matching notes"). */
  emptyMessage?: string | undefined;
  /** Optional sticky footer action below the scrollable options (e.g. "Browse all…"). */
  footer?: CaretListFooter | undefined;
  className?: string | undefined;
};

// Keeps ref access out of CaretList's useMemo so React Compiler preserves memoization.
const caretAnchor =
  (textarea: RefObject<HTMLTextAreaElement | null>, from: number, scrolled: number) => () => {
    const el = textarea.current;
    return el && { contextElement: el, getBoundingClientRect: () => caretRect(el, from, scrolled) };
  };

/**
 * Suggestions for what is being typed in a textarea: a structured, scrollable list under the line
 * of the character at `from`, or over it when there is no room below. Focus and keys stay the
 * textarea's, which says which option (or footer action) is lit (`active`).
 */
export function CaretList<Item extends CaretListOption>({
  id,
  label,
  textarea,
  from,
  scrolled,
  items,
  active,
  onPick,
  emptyMessage = t.shell.noMatches,
  footer,
  className,
}: CaretListProps<Item>) {
  // A new anchor is what has the list measured again.
  const anchor = useMemo(() => caretAnchor(textarea, from, scrolled), [textarea, from, scrolled]);
  const lit = useCallback((el: HTMLButtonElement | null) => {
    el?.scrollIntoView?.({ block: "nearest" });
  }, []);
  const footerActive = footer !== undefined && active === items.length;

  return (
    <Popover open>
      <PopoverContent
        data-slot="pad-caret-list"
        anchor={anchor}
        align="start"
        initialFocus={false}
        finalFocus={false}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- floating popup wraps a listbox and sticky footer action
        role="group"
        aria-label={label}
        className={cn(
          "flex max-h-(--available-height) w-80 max-w-[min(var(--available-width),calc(100vw-2rem))] flex-col gap-0 overflow-hidden p-0",
          className,
        )}
        // The textarea keeps focus, and with it the cursor the pick is written at.
        onMouseDown={(e) => e.preventDefault()}
      >
        <div
          id={id}
          data-slot="pad-caret-listbox"
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <select> and <datalist> can't follow a textarea's caret
          role="listbox"
          aria-label={label}
          className="min-h-0 max-h-72 flex-1 overflow-y-auto overscroll-contain p-1"
        >
          {items.length === 0 ? (
            <div data-slot="pad-caret-empty" className="px-2 py-2">
              <ListMessage render={<output />} className="block">
                {emptyMessage}
              </ListMessage>
            </div>
          ) : (
            items.map((item, i) => {
              const highlighted = i === active;
              return (
                <button
                  type="button"
                  key={item.id}
                  id={caretOptionId(id, i)}
                  ref={highlighted ? lit : undefined}
                  data-slot="pad-caret-option"
                  data-highlighted={highlighted ? "" : undefined}
                  // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <option> lives only in a <select> or <datalist>
                  role="option"
                  tabIndex={-1}
                  aria-selected={highlighted}
                  onClick={() => onPick(item)}
                  className={cn(
                    "flex min-h-8 w-full cursor-default items-start gap-2 rounded-sm px-2 py-1.5 text-left select-none",
                    highlighted
                      ? "bg-accent text-accent-foreground"
                      : "hover:bg-muted text-popover-foreground",
                  )}
                >
                  {item.icon !== undefined && (
                    <span
                      data-slot="pad-caret-option-icon"
                      className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-muted-foreground"
                    >
                      {item.icon}
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span
                      data-slot="pad-caret-option-label"
                      className="min-w-0 truncate text-sm leading-snug font-medium"
                    >
                      {item.label}
                    </span>
                    {item.secondary !== undefined && item.secondary !== null && (
                      <span
                        data-slot="pad-caret-option-secondary"
                        className="flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground"
                      >
                        {item.secondary}
                      </span>
                    )}
                  </span>
                  {item.badge !== undefined && (
                    <span data-slot="pad-caret-option-badge" className="mt-0.5 shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
        {footer && (
          <div data-slot="pad-caret-footer" className="flex-none border-t border-border p-1">
            <button
              type="button"
              id={caretFooterId(id)}
              data-slot="pad-caret-footer-action"
              data-highlighted={footerActive ? "" : undefined}
              tabIndex={-1}
              onClick={footer.onAction}
              className={cn(
                "flex min-h-8 w-full cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs font-medium select-none",
                footerActive
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {footer.icon !== undefined && (
                <span
                  aria-hidden="true"
                  className="flex size-3.5 shrink-0 items-center justify-center"
                >
                  {footer.icon}
                </span>
              )}
              <span className="min-w-0 flex-1 truncate">{footer.label}</span>
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
