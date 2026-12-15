import { useState } from "react";

import { FormulaError, parseTotal } from "@/shared/formula";
import { Button } from "@/web/components/shell/button";
import { FormField } from "@/web/components/shell/form-field";
import { Textarea } from "@/web/components/shell/text-input";
import { t } from "@/web/lib/lang";

/** The first line that doesn't read, with where, in the person's words. */
function firstProblem(lines: readonly string[]): string | null {
  for (const [at, line] of lines.entries())
    try {
      parseTotal(line);
    } catch (error) {
      if (error instanceof FormulaError)
        return t.properties.invalidTotal(at + 1, error.message, error.position + 1);
      throw error;
    }
  return null;
}

/**
 * Editing a view's totals: one `Name = formula` a line (shared/formula.ts), checked as typed so a
 * mistake says where it is before it is applied. The draft starts again whenever the stored
 * totals change elsewhere.
 */
export function TotalsForm({
  lines,
  onChange,
  onDone,
}: {
  lines: readonly string[];
  onChange: (next: string[]) => void;
  onDone: () => void;
}) {
  return <Form key={JSON.stringify(lines)} lines={lines} onChange={onChange} onDone={onDone} />;
}

function Form({
  lines,
  onChange,
  onDone,
}: {
  lines: readonly string[];
  onChange: (next: string[]) => void;
  onDone: () => void;
}) {
  const [text, setText] = useState(lines.join("\n"));
  const typed = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const problem = firstProblem(typed);
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (problem) return;
        onChange(typed);
        onDone();
      }}
    >
      <p className="text-xs text-muted-foreground">{t.properties.totalsHelp}</p>
      <FormField label={t.properties.totalsLines} {...(problem && { error: problem })}>
        <Textarea
          rows={4}
          value={text}
          placeholder={t.properties.totalsExample}
          onValueChange={setText}
        />
      </FormField>
      <Button type="submit" size="sm" disabled={problem !== null}>
        {t.properties.apply}
      </Button>
    </form>
  );
}
