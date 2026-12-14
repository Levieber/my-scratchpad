import { useId, useRef, useState } from "react";

import { ShowcaseCard, StateRow } from "@/web/components/dev/workbench-frame";
import { Button } from "@/web/components/shell/button";
import { CaretList, caretOptionId } from "@/web/components/shell/caret-list";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/web/components/shell/combobox";
import { FormField } from "@/web/components/shell/form-field";
import { Textarea } from "@/web/components/shell/text-input";

const SUGGESTIONS = [
  { label: "#design", next: "#design" },
  { label: "#status:open", next: "#status:open" },
  { label: "in:engineering", next: "in:engineering" },
];

const CARET_ITEMS = [
  { id: "n1", title: "Design tokens" },
  { id: "n2", title: "Release checklist" },
  { id: "n3", title: "Weekly log" },
];

export function CompletionCards() {
  const [query, setQuery] = useState("");
  const [comboOpen, setComboOpen] = useState(false);
  const [caretText, setCaretText] = useState("See [[");
  const [caretOpen, setCaretOpen] = useState(false);
  const [caretActive, setCaretActive] = useState(0);
  const caretRef = useRef<HTMLTextAreaElement>(null);
  const caretListId = useId();

  const filtered = query.trim()
    ? SUGGESTIONS.filter((s) => s.label.toLowerCase().includes(query.trim().toLowerCase()))
    : SUGGESTIONS;

  return (
    <>
      <ShowcaseCard title="Combobox" note="search with suggestions">
        <FormField label="Filter query">
          <Combobox
            items={filtered}
            itemToStringValue={(item) => item.next}
            value={query}
            open={comboOpen && filtered.length > 0}
            onOpenChange={setComboOpen}
            onValueChange={(next) => {
              setQuery(next);
              setComboOpen(true);
            }}
          >
            <ComboboxInput placeholder="Type #design or in:…" onFocus={() => setComboOpen(true)} />
            <ComboboxContent aria-label="Sample suggestions">
              <ComboboxList>
                {(item: (typeof SUGGESTIONS)[number]) => (
                  <ComboboxItem key={item.next} value={item}>
                    {item.label}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </FormField>
      </ShowcaseCard>

      <ShowcaseCard title="CaretList" note="inline wiki-link completion">
        <FormField label="Draft with wiki-link">
          <Textarea
            ref={caretRef}
            value={caretText}
            onValueChange={setCaretText}
            rows={2}
            aria-activedescendant={caretOpen ? caretOptionId(caretListId, caretActive) : undefined}
            onKeyDown={(e) => {
              if (!caretOpen) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCaretActive((i) => (i + 1) % CARET_ITEMS.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCaretActive((i) => (i - 1 + CARET_ITEMS.length) % CARET_ITEMS.length);
              } else if (e.key === "Escape") {
                setCaretOpen(false);
              }
            }}
          />
        </FormField>
        <StateRow label="Caret popup">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCaretOpen((v) => !v);
              caretRef.current?.focus();
            }}
          >
            {caretOpen ? "Hide caret list" : "Show caret list"}
          </Button>
        </StateRow>
        {caretOpen && (
          <CaretList
            id={caretListId}
            label="Sample link suggestions"
            textarea={caretRef}
            from={caretText.length}
            scrolled={0}
            items={CARET_ITEMS}
            itemLabel={(item) => item.title}
            active={caretActive}
            onPick={(item) => {
              setCaretText((cur) => `${cur}${item.title}]] `);
              setCaretOpen(false);
            }}
          />
        )}
      </ShowcaseCard>
    </>
  );
}
