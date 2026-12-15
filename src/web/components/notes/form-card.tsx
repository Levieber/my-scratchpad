import { useState } from "react";

import type { PadFormData } from "@/shared/components";
import { defaultAnswers, type FormField as Question, type FormIssue } from "@/shared/forms";
import { Button } from "@/web/components/shell/button";
import { DateField } from "@/web/components/shell/date-field";
import { FormField } from "@/web/components/shell/form-field";
import { Select } from "@/web/components/shell/select";
import { Input, Textarea } from "@/web/components/shell/text-input";
import { openNote } from "@/web/hooks/editor.hook";
import { formToday, submitForm } from "@/web/hooks/form.hook";
import { t } from "@/web/lib/lang";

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
  if (field.type === "date")
    return (
      <DateField label={field.label} value={value} invalid={invalid} onValueChange={onChange} />
    );
  return (
    <Input
      name={field.name}
      value={value}
      type={field.type === "email" ? "email" : "text"}
      inputMode={field.type === "number" || field.type === "money" ? "decimal" : undefined}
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
  const [answers, setAnswers] = useState(() => defaultAnswers(form, formToday()));
  const [issues, setIssues] = useState<FormIssue[]>([]);
  const [added, setAdded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const issueOf = (name: string) => issues.find((i) => i.field === name)?.message;

  const submit = async () => {
    setFailed(null);
    const result = await submitForm(form, host, answers);
    if (result.ok) {
      setIssues([]);
      setAnswers(defaultAnswers(form, formToday()));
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
      className={`flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-background px-4 py-3 text-base/normal ${nested ? "" : "my-3"}`}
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
        {failed && (
          <span role="alert" className="text-caption text-destructive">
            {t.components.formFailed(failed)}
          </span>
        )}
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
