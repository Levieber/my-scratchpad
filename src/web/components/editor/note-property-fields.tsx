// The inputs of a note's properties, one per kind of value. Each keeps what is typed and stores it
// once it is a valid value of its kind.
import { useState } from "react";

import { currencyCodes, readValue } from "@/shared/properties";
import { Button } from "@/web/components/shell/button";
import { ChoicePicker, type PickerWords } from "@/web/components/shell/choice-picker";
import { GROUP_INPUT, InputGroup } from "@/web/components/shell/input-group";
import { Input } from "@/web/components/shell/text-input";
import { lastCurrency, rememberCurrency } from "@/web/lib/editor-prefs";

/** How many suggestions a field offers under it. */
export const MAX_SUGGESTIONS = 6;

const CURRENCY_CHOICES = currencyCodes.map((c) => ({ id: c, label: c.toUpperCase() }));

const CURRENCY_WORDS: PickerWords = {
  label: "Currency",
  pick: "Pick a currency",
  find: "Find a currency",
  list: "Currencies",
  missing: "No currency is called",
};

const formatters = new Map<string, Intl.NumberFormat>();
const moneyFormat = (currency: string) => {
  let format = formatters.get(currency);
  if (!format) {
    format = new Intl.NumberFormat(undefined, { style: "currency", currency });
    formatters.set(currency, format);
  }
  return format;
};

const moneyOf = (currency: string, amount: string) => `${currency}${amount}`;

/** The value to store for what was typed, or null when it isn't one yet. */
const numberOf = (text: string): string | null => {
  const spelled = text.trim().replace(",", ".");
  return readValue(spelled).type === "number" ? spelled : null;
};

const textOf = (text: string): string | null => text.replace(/,/g, "").trim() || null;

/**
 * What is typed, kept as typed. Each valid form of it is stored with `onSet` when it differs from
 * `value`; the field follows `value` when it moves without it (a restore, another device).
 */
function useTyped(
  value: string,
  valid: (typed: string) => string | null,
  onSet: (stored: string) => void,
) {
  const [typed, setTyped] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== valid(typed)) setTyped(value);
  }
  const onChange = (t: string) => {
    setTyped(t);
    const next = valid(t);
    if (next !== null && next !== value) onSet(next);
  };
  return [typed, onChange] as const;
}

/** Money is a currency code, then the amount (`brl-42.50`), typed beside a currency picker. */
export function MoneyField({
  name,
  value,
  onSet,
}: {
  name: string;
  value: string;
  onSet: (value: string) => void;
}) {
  const parsed = readValue(value);
  const [currency, setCurrency] = useState(() =>
    parsed.type === "money" ? parsed.currency : lastCurrency(),
  );
  const [typed, onChange] = useTyped(
    parsed.type === "money" ? value.slice(3) : "",
    numberOf,
    (amount) => onSet(moneyOf(currency, amount)),
  );
  const amount = numberOf(typed);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <InputGroup>
        <ChoicePicker
          variant="addon"
          words={{ ...CURRENCY_WORDS, label: `${name} currency` }}
          choices={CURRENCY_CHOICES}
          value={currency}
          onValueChange={(next) => {
            setCurrency(next);
            rememberCurrency(next);
            if (amount !== null) onSet(moneyOf(next, amount));
          }}
        />
        <Input
          aria-label={name}
          aria-invalid={typed.trim() !== "" && amount === null}
          inputMode="decimal"
          className={GROUP_INPUT}
          value={typed}
          onValueChange={onChange}
        />
      </InputGroup>
      {amount !== null && (
        // Its own line under the controls: the amount never wraps the row.
        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {moneyFormat(currency).format(Number(amount))}
        </span>
      )}
    </div>
  );
}

/**
 * The suggestions for what is typed, as buttons under the field: the names or values already in use
 * that contain it. A plain list, not a combobox, so it works the same on every device and in a dialog.
 */
export function Suggestions({
  label,
  items,
  onPick,
}: {
  label: string;
  items: readonly string[];
  onPick: (item: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <fieldset aria-label={label} className="flex min-w-0 flex-wrap gap-1.5 border-0 p-0">
      {items.map((item) => (
        <Button
          key={item}
          variant="outline"
          size="sm"
          className="h-7 font-normal"
          onClick={() => onPick(item)}
        >
          {item}
        </Button>
      ))}
    </fieldset>
  );
}

/** Text, with the values this property already has offered as suggestions. */
export function TextField({
  name,
  value,
  onSet,
  suggestions,
}: {
  name: string;
  value: string;
  onSet: (value: string) => void;
  suggestions: readonly string[];
}) {
  const [typed, onChange] = useTyped(value, textOf, onSet);
  const query = typed.trim().toLowerCase();
  const matches = suggestions
    .filter((s) => s.toLowerCase().includes(query) && s !== typed)
    .slice(0, MAX_SUGGESTIONS);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Input
        aria-label={name}
        className="h-9 w-full min-w-0"
        value={typed}
        onValueChange={onChange}
      />
      <Suggestions label={`${name} values`} items={matches} onPick={(s) => onChange(s)} />
    </div>
  );
}

export function NumberField({
  name,
  value,
  onSet,
}: {
  name: string;
  value: string;
  onSet: (value: string) => void;
}) {
  const [typed, onChange] = useTyped(value, numberOf, onSet);
  return (
    <Input
      aria-label={name}
      aria-invalid={typed.trim() !== "" && numberOf(typed) === null}
      inputMode="decimal"
      className="h-9 w-full min-w-0"
      value={typed}
      onValueChange={onChange}
    />
  );
}
