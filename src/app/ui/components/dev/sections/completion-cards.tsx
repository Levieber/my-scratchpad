import { useState } from "react";

import { CaretListCard } from "@/app/ui/components/dev/sections/caret-list-card";
import { ShowcaseCard } from "@/app/ui/components/dev/workbench-frame";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/components/controls/combobox";
import { FormField } from "@/shared/ui/components/controls/form-field";

const SUGGESTIONS = [
  { label: "#design", next: "#design" },
  { label: "#status:open", next: "#status:open" },
  { label: "in:engineering", next: "in:engineering" },
];

const CATEGORIES = ["architecture", "design-system", "operations", "personal"];

export function CompletionCards() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("des");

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
      <CaretListCard />
    </>
  );
}
