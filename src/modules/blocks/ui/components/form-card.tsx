import { useState } from "react";

import { timeZone } from "@/app/ui/helpers/time-zone";
import type { PadFormData } from "@/modules/blocks/domain/components";
import {
  defaultAnswers,
  type FormField as Question,
  type FormIssue,
} from "@/modules/blocks/domain/forms";
import { Failed } from "@/modules/blocks/ui/components/card-said";
import { CARD_SURFACE } from "@/modules/blocks/ui/components/card-surface";
import { formToday, submitForm } from "@/modules/blocks/ui/hooks/form.hook";
import { lastCurrency, rememberCurrency } from "@/modules/editor/ui/helpers/editor-prefs";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { currencyCodes, joinMoney, splitMoney } from "@/modules/properties/domain/properties";
import { wordRule } from "@/shared/i18n";
import { Button } from "@/shared/ui/components/controls/button";
import { DateField } from "@/shared/ui/components/controls/date-field";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { SignedInput } from "@/shared/ui/components/controls/input-group";
import { InputGroupSelect, Select } from "@/shared/ui/components/controls/select";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { dictionary, t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { wholeId } from "@/shared/ui/helpers/whole-id";

const CURRENCY_CHOICES = currencyCodes.map((c) => ({ value: c, label: c.toUpperCase() }));

/**
 * A money answer is always a currency and an amount with its sign (`brl42.50`): the default's
 * currency or the form's own `currency` starts the picker, else the one used last on this device.
 */
function MoneyInput({
  field,
  value,
  invalid,
  onChange,
}: {
  field: Question;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  const [fallbackCurrency, setFallbackCurrency] = useState(
    () => splitMoney(value, field.currency ?? lastCurrency()).currency,
  );
  const { currency, amount } = splitMoney(value, fallbackCurrency);
  const update = (next: string) => {
    const joined = joinMoney(currency, next);
    const parsed = splitMoney(joined, currency);
    if (parsed.currency !== fallbackCurrency) setFallbackCurrency(parsed.currency);
    onChange(joined);
  };
  return (
    <SignedInput
      label={field.label}
      signLabel={t.properties.negative(field.label)}
      name={field.name}
      value={amount}
      invalid={invalid}
      onValueChange={(typed) => update(typed.replace(",", "."))}
      leading={
        <InputGroupSelect
          label={t.properties.currency(field.label)}
          popupLabel={t.properties.pickCurrency}
          listLabel={t.properties.currencies}
          options={CURRENCY_CHOICES}
          value={currency}
          onValueChange={(next) => {
            setFallbackCurrency(next);
            rememberCurrency(next);
            onChange(joinMoney(next, amount));
          }}
          search={{ label: t.properties.findCurrency, empty: t.properties.noCurrency }}
        />
      }
    />
  );
}

function FieldInput({
  field,
  value,
  invalid,
  onChange,
}: {
  field: Question;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  if (field.type === "long")
    return (
      <Textarea
        name={field.name}
        value={value}
        rows={3}
        aria-invalid={invalid || undefined}
        onValueChange={onChange}
      />
    );
  if (field.type === "choice")
    return (
      <Select
        label={field.label}
        value={value}
        invalid={invalid}
        options={(field.choices ?? []).map((c) => ({ value: c, label: c }))}
        placeholder={t.components.formChoose}
        onValueChange={onChange}
      />
    );
  if (field.type === "money")
    return <MoneyInput field={field} value={value} invalid={invalid} onChange={onChange} />;
  if (field.type === "number")
    return (
      <SignedInput
        label={field.label}
        signLabel={t.properties.negative(field.label)}
        name={field.name}
        value={value}
        invalid={invalid}
        onValueChange={(typed) => onChange(typed.replace(",", "."))}
      />
    );
  if (field.type === "date")
    return (
      <DateField
        label={field.label}
        value={value}
        timeZone={timeZone()}
        invalid={invalid}
        onValueChange={onChange}
      />
    );
  return (
    <Input
      name={field.name}
      value={value}
      type={field.type === "email" ? "email" : "text"}
      aria-invalid={invalid || undefined}
      onValueChange={onChange}
    />
  );
}

/**
 * A `pad-form` in the Read view: each submission becomes a note through the outbox, so it works
 * offline and is attributed to the person like any edit. The answers clear once it is queued.
 */
export function FormCard({
  form,
  host,
  nested = false,
}: {
  form: PadFormData;
  host: string;
  nested?: boolean;
}) {
  const [answers, setAnswers] = useState(() => defaultAnswers(form, formToday(), lastCurrency()));
  const [issues, setIssues] = useState<FormIssue[]>([]);
  const [added, setAdded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const issueOf = (name: string) => {
    const issue = issues.find((i) => i.field === name);
    return issue && wordRule(dictionary, issue);
  };

  const submit = async () => {
    setFailed(null);
    const result = await submitForm(form, host, answers);
    if (result.ok) {
      setIssues([]);
      setAnswers(defaultAnswers(form, formToday(), lastCurrency()));
      setAdded(result.id);
    } else {
      setIssues(result.issues ?? []);
      setFailed(result.failed ?? null);
      setAdded(null);
    }
  };

  return (
    <form
      data-slot="pad-form"
      aria-label={t.components.formRegion}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className={cn(CARD_SURFACE, "flex-col gap-3", !nested && "my-3")}
    >
      <div className="grid grid-cols-1 gap-3 wide:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
        {form.fields.map((field) => (
          <FormField
            key={field.name}
            className="min-w-0"
            label={`${field.label}${field.required ? "" : ` (${t.components.formOptional})`}`}
            error={issueOf(field.name)}
          >
            <FieldInput
              field={field}
              value={answers[field.name] ?? ""}
              invalid={issueOf(field.name) !== undefined}
              onChange={(value) => setAnswers((a) => ({ ...a, [field.name]: value }))}
            />
          </FormField>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">{form.button ?? t.components.formAdd}</Button>
        {failed && <Failed>{wholeId(t.components.formFailed(failed))}</Failed>}
        {added && (
          <output className="text-caption text-muted-foreground">
            {t.components.formAdded}{" "}
            <Button variant="link" size="xs" onClick={() => void openNote(added)}>
              {t.components.formOpen}
            </Button>
          </output>
        )}
      </div>
    </form>
  );
}
