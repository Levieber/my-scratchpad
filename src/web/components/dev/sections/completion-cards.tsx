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

const CATEGORIES = ["architecture", "design-system", "operations", "personal"];

const CARET_ITEMS = [
  { id: "n1", title: "Design tokens" },
  { id: "n2", title: "Release checklist" },
  { id: "n3", title: "Weekly log" },
];

export function CompletionCards() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("des");
  const [caretText, setCaretText] = useState("See [[");
  const [caretOpen, setCaretOpen] = useState(false);
  const [caretActive, setCaretActive] = useState(0);
  const caretRef = useRef<HTMLTextAreaElement>(null);
  const caretListId = useId();

  const filtered = query.trim()
    ? SUGGESTIONS.filter((s) => s.label.toLowerCase().includes(query.trim().toLowerCase()))
    : SUGGESTIONS;

  const matchedCategories = category.trim()
    ? CATEGORIES.filter(
        (c) => c.toLowerCase().includes(category.trim().toLowerCase()) && c !== category.trim(),
      )
    : CATEGORIES;

  return (
    <>
      <ShowcaseCard title="Combobox" note="focus-gated popups, empty, disabled, invalid">
        <FormField label="Filter query">
          <Combobox
            items={filtered}
            itemToStringValue={(item) => item.next}
            value={query}
            openOnFocus
            onValueChange={(next) => setQuery(next)}
          >
            <ComboboxInput placeholder="Type #design or in:…" />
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
        <FormField label="Category (adjacent focus switch)">
          <Combobox
            items={matchedCategories}
            itemToStringValue={(item) => item}
            value={category}
            openOnFocus
            onValueChange={(next) => setCategory(next)}
          >
            <ComboboxInput placeholder="Focus to see suggestions…" />
            <ComboboxContent aria-label="Category suggestions">
              <ComboboxList>
                {(item: string) => (
                  <ComboboxItem key={item} value={item}>
                    {item}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </FormField>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <FormField label="Disabled combobox">
            <Combobox items={[]} itemToStringValue={(s: string) => s} value="Locked">
              <ComboboxInput disabled readOnly />
            </Combobox>
          </FormField>
          <FormField label="Invalid combobox" error="Unknown value.">
            <Combobox items={[]} itemToStringValue={(s: string) => s} value="bad">
              <ComboboxInput aria-invalid={true} />
            </Combobox>
          </FormField>
        </div>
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
