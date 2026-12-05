import { useLayoutEffect, useRef, useState } from "react";

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@/web/components/ui/autocomplete";
import { searchRef } from "@/web/hooks/focus";
import { useTags } from "@/web/hooks/notes.hook";
import { usePageChoices } from "@/web/hooks/pages.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { shortcutText } from "@/web/lib/keys";
import { type Suggestion, suggest, tokenAt } from "@/web/lib/suggest";
import { cn } from "@/web/lib/utils";

/** The text after `in:` in the word at the caret, or null when that word isn't one. */
const pageText = (word: string) => (/^in:/i.test(word) ? word.slice(3).replace(/"/g, "") : null);

/**
 * The search box, which suggests what the word being typed could become: an operator, a tag
 * prefix's values with their counts, a tag, a page for `in:` (picked by title, written as its
 * id). Nothing is highlighted until an arrow key says so, so Enter and typing stay the box's.
 */
export function SearchBox() {
  const { q, filter } = useSearch();
  const [caret, setCaret] = useState(q.length);
  const [open, setOpen] = useState(false);
  const word = tokenAt(q, Math.min(caret, q.length)).text;
  const pages = usePageChoices(pageText(word));
  const items = suggest(q, Math.min(caret, q.length), { tags: useTags(), pages });
  // After a pick, where the caret goes, and whether the list stays open for the rest of it.
  const picked = useRef<Suggestion | null>(null);

  useLayoutEffect(() => {
    const pick = picked.current;
    if (!pick || pick.next !== q) return;
    picked.current = null;
    searchRef.current?.setSelectionRange(pick.caret, pick.caret);
    setCaret(pick.caret);
  }, [q]);

  return (
    <Autocomplete
      mode="none"
      items={items}
      itemToStringValue={(s: Suggestion) => s.next}
      value={q}
      open={open && items.length > 0}
      onOpenChange={(next, details) => {
        if (!next && details.reason === "item-press" && picked.current?.more) return;
        setOpen(next);
      }}
      onValueChange={(next, details) => {
        if (details.reason === "item-press") {
          picked.current = items.find((s) => s.next === next) ?? null;
        } else {
          const field = details.event?.target;
          if (field instanceof HTMLInputElement) setCaret(field.selectionStart ?? next.length);
          setOpen(true);
        }
        filter(next);
      }}
    >
      <AutocompleteInput
        className="min-w-48 flex-1"
        ref={searchRef}
        type="search"
        aria-label="Search"
        placeholder={`Search…  (${shortcutText("Mod+K")})`}
        aria-keyshortcuts="Control+K Meta+K"
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? q.length)}
      />
      <AutocompleteContent aria-label="Suggestions">
        <AutocompleteList>
          {(s: Suggestion) => (
            <AutocompleteItem key={s.next} value={s}>
              <span className={cn("min-w-0 flex-1 truncate", !s.page && "font-mono text-xs")}>
                {s.label}
              </span>
              {s.detail && (
                <span className="truncate text-xs text-muted-foreground">{s.detail}</span>
              )}
              {s.count && (
                <span className="text-xs text-muted-foreground tabular-nums">{s.count}</span>
              )}
            </AutocompleteItem>
          )}
        </AutocompleteList>
      </AutocompleteContent>
    </Autocomplete>
  );
}
