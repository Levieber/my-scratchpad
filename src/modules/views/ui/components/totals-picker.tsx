import { useState } from "react";

import { AUTHORING_LANG, lineError } from "@/modules/blocks/domain/authoring-errors";
import { FormulaError, parseTotal } from "@/modules/formulas/domain/formula";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Textarea } from "@/shared/ui/components/controls/text-input";
import { t } from "@/shared/ui/helpers/lang";

/** What a line is checked with: it throws a FormulaError saying what is wrong, and where. */
export type LineCheck = (line: string, lines: readonly string[]) => void;

/** The first line that doesn't read, with where. */
function firstProblem(lines: readonly string[], check: LineCheck): string | null {
  for (const [at, line] of lines.entries())
    try {
      check(line, lines);
    } catch (error) {
      if (error instanceof FormulaError) return lineError(at, error);
      throw error;
    }
  return null;
}

/**
 * Editing a view's totals, formulas or inputs: one `Name = formula` a line (formulas/domain/formula.ts), checked as typed so a
 * mistake says where it is before it is applied. The draft starts again whenever the stored
 * totals change elsewhere.
 */
export function TotalsForm(props: Pick<LinesProps, "lines" | "onChange" | "onDone">) {
  return (
    <LinesForm
      {...props}
      check={(line) => parseTotal(line)}
      label={t.properties.totalsLines}
      help={t.properties.totalsHelp}
      example={t.properties.totalsExample}
    />
  );
}

type LinesProps = {
  lines: readonly string[];
  onChange: (next: string[]) => void;
  onDone: () => void;
  check: LineCheck;
  label: string;
  help: string;
  example: string;
  /** A line under the help that says something about what is typed, when there is something. */
  notice?: string | undefined;
};

/** A textarea of lines, one a line, each checked as typed: totals, formulas and inputs share it. */
export function LinesForm(props: LinesProps) {
  return <Form key={JSON.stringify(props.lines)} {...props} />;
}

function Form({ lines, onChange, onDone, check, label, help, example, notice }: LinesProps) {
  const [text, setText] = useState(lines.join("\n"));
  const typed = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const problem = firstProblem(typed, check);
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
      <p className="text-xs text-muted-foreground">{help}</p>
      {notice && <p className="text-xs text-muted-foreground">{notice}</p>}
      <FormField
        label={label}
        {...(problem && { error: <span lang={AUTHORING_LANG}>{problem}</span> })}
      >
        <Textarea rows={4} value={text} placeholder={example} onValueChange={setText} />
      </FormField>
      <Button type="submit" size="sm" disabled={problem !== null}>
        {t.properties.apply}
      </Button>
    </form>
  );
}
