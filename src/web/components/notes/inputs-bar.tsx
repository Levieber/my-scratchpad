import { useState } from "react";

import { isInputValue } from "@/shared/formula";
import { readInputLines } from "@/shared/layouts";
import type { LayoutOptions } from "@/web/components/notes/layout-settings";
import { Input } from "@/web/components/shell/text-input";
import { readInput, withInputValue } from "@/web/lib/computing";
import { t } from "@/web/lib/lang";

/**
 * The values typed into a view (`options.inputs`), as fields above it: a rate, a limit, a day.
 * Leaving a field (or Enter) saves its line in the view, so the value keeps its history and every
 * client computes with it; a value that isn't of the input's type isn't saved and says so. Where
 * the place can't change the view (a shared page) the fields are left out: a visitor sees the
 * computed values, not the owner's inputs.
 */
export function InputsBar({
  options,
  editable,
  hidden,
}: {
  options: LayoutOptions;
  editable: boolean;
  /** The inputs shown elsewhere (a note's `pad-input` fields), left out here. */
  hidden?: ReadonlySet<string> | undefined;
}) {
  const lines = readInputLines(options.get("inputs"));
  const inputs = lines.flatMap((line, at) => {
    const input = readInput(line);
    return input && !hidden?.has(input.name) ? [{ at, input }] : [];
  });
  if (!editable || !inputs.length) return null;
  return (
    <form
      aria-label={t.properties.inputsRegion}
      className="flex flex-wrap items-end gap-x-3 gap-y-2 pb-2"
      onSubmit={(e) => e.preventDefault()}
    >
      {inputs.map(({ at, input }) => (
        <Field
          key={`${input.name}:${input.value}`}
          label={input.label}
          type={input.type}
          value={input.value}
          onSave={(value) => {
            const next = lines.map((line, i) => (i === at ? withInputValue(line, value) : line));
            options.set("inputs", next);
          }}
        />
      ))}
    </form>
  );
}

export function Field({
  label,
  type,
  value,
  onSave,
}: {
  label: string;
  type: "number" | "money" | "date" | "text";
  value: string;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const bad = !isInputValue(type, draft);
  const save = () => {
    if (!bad && draft.trim() !== value.trim()) onSave(draft);
  };
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
      <span className="truncate">{label}</span>
      <Input
        className="w-36 max-w-full"
        type={type === "date" ? "date" : "text"}
        inputMode={type === "number" ? "decimal" : undefined}
        value={draft}
        aria-invalid={bad || undefined}
        onValueChange={setDraft}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
        }}
      />
    </label>
  );
}
