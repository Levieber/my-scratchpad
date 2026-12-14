import { useState } from "react";

import { CompletionCards } from "@/web/components/dev/sections/completion-cards";
import { ShowcaseCard, StateRow } from "@/web/components/dev/workbench-frame";
import { ChoicePicker, type PickerWords } from "@/web/components/shell/choice-picker";
import { DateField } from "@/web/components/shell/date-field";
import { FormField } from "@/web/components/shell/form-field";
import { GROUP_INPUT, InputGroup } from "@/web/components/shell/input-group";
import { PageSection } from "@/web/components/shell/page";
import { Input, Textarea } from "@/web/components/shell/text-input";

const SPACE_WORDS: PickerWords = {
  label: "Space",
  pick: "Pick a Space",
  find: "Find a Space",
  list: "Spaces",
  all: "All spaces",
  missing: "No Space is called",
};

const CURRENCY_WORDS: PickerWords = {
  label: "Currency",
  pick: "Pick a currency",
  find: "Find a currency",
  list: "Currencies",
  missing: "No currency is called",
};

const SPACES = [
  { id: "eng", label: "Engineering" },
  { id: "writing", label: "Writing" },
  { id: "home", label: "Home & errands" },
];

const CURRENCIES = [
  { id: "USD", label: "USD" },
  { id: "EUR", label: "EUR" },
  { id: "GBP", label: "GBP" },
];

export function InputsSection() {
  const [name, setName] = useState("Q3 roadmap");
  const [notes, setNotes] = useState("Draft notes for the next sprint.");
  const [space, setSpace] = useState("eng");
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("149.00");
  const [due, setDue] = useState("2026-12-20");
  const [emptyDate, setEmptyDate] = useState("");

  return (
    <PageSection
      id="inputs"
      title="Inputs & forms"
      description="Text fields, invalid/disabled states, input groups, searchable pickers, calendar, combobox, and caret completion."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ShowcaseCard title="FormField, Input & Textarea" note="default, disabled, invalid">
          <FormField label="Note title">
            <Input value={name} onValueChange={setName} placeholder="Untitled" />
          </FormField>
          <FormField label="Disabled field">
            <Input value="Read-only value" disabled readOnly />
          </FormField>
          <FormField label="View name (invalid)" error="A view with this name already exists.">
            <Input defaultValue="Tasks" aria-invalid={true} />
          </FormField>
          <FormField label="Summary">
            <Textarea value={notes} onValueChange={setNotes} rows={2} />
          </FormField>
          <FormField label="Blocked summary (invalid)" error="Body must not be empty.">
            <Textarea defaultValue="" aria-invalid={true} rows={2} placeholder="Write something…" />
          </FormField>
        </ShowcaseCard>

        <ShowcaseCard
          title="InputGroup, ChoicePicker & DateField"
          note="chip, field, addon, calendar"
        >
          <StateRow label="ChoicePicker variants">
            <ChoicePicker
              words={SPACE_WORDS}
              choices={SPACES}
              last={{ id: "none", label: "No space" }}
              value={space}
              onValueChange={setSpace}
              variant="chip"
            />
            <ChoicePicker
              words={SPACE_WORDS}
              choices={SPACES}
              value={space}
              onValueChange={setSpace}
              variant="field"
            />
          </StateRow>
          <FormField label="Amount (InputGroup + addon)">
            <InputGroup>
              <ChoicePicker
                words={CURRENCY_WORDS}
                choices={CURRENCIES}
                value={currency}
                onValueChange={setCurrency}
                variant="addon"
              />
              <Input
                value={amount}
                onValueChange={setAmount}
                inputMode="decimal"
                aria-label="Amount value"
                className={GROUP_INPUT}
              />
            </InputGroup>
          </FormField>
          <StateRow label="DateField (populated & empty)">
            <DateField label="Due date" value={due} onValueChange={setDue} />
            <DateField label="Start date" value={emptyDate} onValueChange={setEmptyDate} />
          </StateRow>
        </ShowcaseCard>

        <CompletionCards />
      </div>
    </PageSection>
  );
}
