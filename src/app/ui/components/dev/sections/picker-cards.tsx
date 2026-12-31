import { useState } from "react";

import { DateMultiCard } from "@/app/ui/components/dev/sections/date-multi-card";
import { ShowcaseCard, StateRow } from "@/app/ui/components/dev/workbench-frame";
import { FormField } from "@/shared/ui/components/controls/form-field";
import {
  GROUP_INPUT,
  InputGroup,
  InputGroupSign,
  isNegativeText,
  toggleSign,
} from "@/shared/ui/components/controls/input-group";
import {
  FilterSelect,
  InputGroupSelect,
  Select,
  type SelectOption,
} from "@/shared/ui/components/controls/select";
import { Input } from "@/shared/ui/components/controls/text-input";

const TYPES: SelectOption[] = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "money", label: "Money" },
  { value: "date", label: "Date" },
];

const SPACES = [
  { value: "eng", label: "Engineering" },
  { value: "writing", label: "Writing" },
  { value: "home", label: "Home & errands" },
];

const CURRENCIES = [
  { value: "USD", label: "USD" },
  { value: "EUR", label: "EUR" },
  { value: "GBP", label: "GBP" },
  { value: "BRL", label: "BRL" },
];

const noop = () => {};

export function PickerCards() {
  const [kind, setKind] = useState("text");
  const [emptyKind, setEmptyKind] = useState("");
  const [space, setSpace] = useState("eng");
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("149.00");
  const [badAmount, setBadAmount] = useState("abc");

  return (
    <>
      <ShowcaseCard
        title="Select, FilterSelect & InputGroupSelect"
        note="compact, searchable, chip, addon, empty, disabled, invalid"
      >
        <StateRow label="Compact & searchable Select">
          <Select label="Property type" options={TYPES} value={kind} onValueChange={setKind} />
          <Select
            label="Empty type"
            options={TYPES}
            value={emptyKind}
            placeholder="Pick a type…"
            onValueChange={setEmptyKind}
          />
          <Select
            label="Space field"
            options={SPACES}
            value={space}
            onValueChange={setSpace}
            search={{ label: "Find a Space", empty: "No Space is called" }}
          />
        </StateRow>
        <StateRow label="Select disabled & invalid">
          <Select label="Locked type" options={TYPES} value="date" disabled onValueChange={noop} />
          <Select
            label="Invalid type"
            options={TYPES}
            value=""
            placeholder="Required…"
            invalid
            onValueChange={noop}
          />
        </StateRow>
        <StateRow label="FilterSelect (toolbar chip)">
          <FilterSelect
            label="Space:"
            popupLabel="Pick a Space"
            listLabel="Spaces"
            allOption={{ label: "All spaces" }}
            pinnedOption={{ value: "none", label: "No space" }}
            options={SPACES}
            value={space}
            onValueChange={setSpace}
            search={{ label: "Find a Space", empty: "No Space is called" }}
          />
          <FilterSelect
            label="Disabled:"
            options={SPACES}
            allOption={{ label: "All spaces" }}
            value=""
            disabled
            onValueChange={noop}
          />
        </StateRow>
        <FormField label="Amount (InputGroup + InputGroupSelect + InputGroupSign)">
          <InputGroup>
            <InputGroupSelect
              label="Currency"
              options={CURRENCIES}
              value={currency}
              onValueChange={setCurrency}
              search={{ label: "Find a currency", empty: "No currency is called" }}
            />
            <InputGroupSign
              label="Amount negative"
              negative={isNegativeText(amount)}
              onToggle={() => setAmount(toggleSign(amount))}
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
        <FormField label="Invalid amount" error="Enter a valid number.">
          <InputGroup invalid>
            <InputGroupSelect
              label="Invalid currency"
              options={CURRENCIES}
              value="EUR"
              onValueChange={noop}
            />
            <Input
              value={badAmount}
              onValueChange={setBadAmount}
              aria-invalid={true}
              aria-label="Invalid amount value"
              className={GROUP_INPUT}
            />
          </InputGroup>
        </FormField>
      </ShowcaseCard>
      <DateMultiCard />
    </>
  );
}
