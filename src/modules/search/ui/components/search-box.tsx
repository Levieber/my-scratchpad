import { SearchIcon } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { searchBox } from "@/app/ui/hooks/focus";
import { type Suggestion, suggest, tokenAt } from "@/modules/editor/ui/helpers/suggest";
import { useTags } from "@/modules/notes/ui/hooks/notes.hook";
import { usePageChoices } from "@/modules/notes/ui/hooks/pages.hook";
import { toNotesList } from "@/modules/notes/ui/hooks/show-notes.hook";
import { filterSearch, useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/components/controls/combobox";
import { Kbd } from "@/shared/ui/components/overlays/hint";
import { ariaKeysOf, shortcutText } from "@/shared/ui/helpers/keys";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/** The text after `in:` in the word at the caret, or null when that word isn't one. */
const pageText = (word: string) => (/^in:/i.test(word) ? word.slice(3).replace(/"/g, "") : null);

/**
 * The search box, which suggests what the word being typed could become: an operator, a tag
 * prefix's values with their counts, a tag, a page for `in:` (picked by title, written as its
 * id). Nothing is highlighted until an arrow key says so, so Enter and typing stay the box's.
 * Typing shows the list, wherever the person was. `onEnter`: what Enter does when no suggestion
 * is highlighted (the drawer's box closes the drawer, so the results show).
 */
export function SearchBox({ onEnter }: { onEnter?: (() => void) | undefined }) {
  const q = useSearchValue((s) => s.q);
  // The results are the list: a note on the canvas, or another page, gives way to it (once, so
  // typing never pushes per keystroke). Clearing the box (Escape clears it too) asks for no
  // results, so it leaves the page where it is.
  const filter = (next: string) => {
    if (next === q) return;
    if (next.trim()) toNotesList();
    filterSearch(next);
  };
  const [caret, setCaret] = useState(q.length);
  const [open, setOpen] = useState(false);
  const word = tokenAt(q, Math.min(caret, q.length)).text;
  const pages = usePageChoices(pageText(word));
  const items = suggest(q, Math.min(caret, q.length), { tags: useTags(), pages });
  // After a pick, where the caret goes, and whether the list stays open for the rest of it.
  const picked = useRef<Suggestion | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const ref = useCallback((el: HTMLInputElement | null) => {
    input.current = el;
    return searchBox(el);
  }, []);

  useLayoutEffect(() => {
    const pick = picked.current;
    if (!pick || pick.next !== q) return;
    picked.current = null;
    input.current?.setSelectionRange(pick.caret, pick.caret);
    setCaret(pick.caret);
  }, [q]);

  return (
    <Combobox
      items={items}
      itemToStringValue={(s: Suggestion) => s.next}
      value={q}
      clearOnEscape
      open={open && items.length > 0}
      onOpenChange={(next, reason) => {
        if (!next && reason === "item-press" && picked.current?.more) return;
        setOpen(next);
      }}
      onValueChange={(next, details) => {
        if (details.reason === "item-press") {
          picked.current = items.find((s) => s.next === next) ?? null;
        } else {
          if (details.selectionStart !== null) setCaret(details.selectionStart);
          setOpen(true);
        }
        filter(next);
      }}
    >
      <div className="relative flex min-w-0 flex-1 items-center">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground"
        />
        <ComboboxInput
          className={cn("min-w-0 flex-1 bg-card pl-8 dark:bg-card", !q && "wide:pr-16")}
          ref={ref}
          type="search"
          aria-label={t.common.search}
          placeholder={t.notes.searchPlaceholder}
          aria-keyshortcuts={ariaKeysOf("Mod+K")}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? q.length)}
          onKeyDown={(e) => {
            // A highlighted suggestion is the input's active descendant: Enter picks it instead.
            if (e.key === "Enter" && !e.currentTarget.getAttribute("aria-activedescendant"))
              onEnter?.();
          }}
        />
        {!q && (
          <Kbd aria-hidden="true" className="pointer-events-none absolute right-2 max-wide:hidden">
            {shortcutText("Mod+K")}
          </Kbd>
        )}
      </div>
      <ComboboxContent aria-label={t.notes.suggestions}>
        <ComboboxList>
          {(s: Suggestion) => (
            <ComboboxItem key={s.next} value={s}>
              <span className={cn("min-w-0 flex-1 truncate", !s.page && "font-mono text-xs")}>
                {s.label}
              </span>
              {s.detail && (
                <span className="truncate text-xs text-muted-foreground">{s.detail}</span>
              )}
              {s.count && (
                <span className="text-xs text-muted-foreground tabular-nums">{s.count}</span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
