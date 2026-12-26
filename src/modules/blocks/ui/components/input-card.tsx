import { useState } from "react";

import type { PadInputData } from "@/modules/blocks/domain/components";
import { useNoteInputs } from "@/modules/blocks/ui/components/note-inputs";
import { isInputValue } from "@/modules/formulas/domain/formula";
import { Input } from "@/shared/ui/components/controls/text-input";
import { t } from "@/shared/ui/helpers/lang";

/**
 * A `pad-input` block as a field in the note: leaving it saves its value in the block, so the note
 * keeps its history and every view and total of the note reads the new value. In a note that can't
 * be edited the value is shown, not asked for.
 */
export function InputCard({ input, nested }: { input: PadInputData; nested: boolean }) {
  const { set } = useNoteInputs();
  return set ? (
    <form
      data-slot="pad-note-input"
      aria-label={t.properties.inputsRegion}
      className={nested ? "min-w-0" : "my-3 min-w-0"}
      onSubmit={(e) => e.preventDefault()}
    >
      <Field
        key={`${input.name}:${input.value}`}
        label={input.label}
        type={input.type}
        value={input.value}
        onSave={(value) => set(input.name, value)}
      />
    </form>
  ) : (
    <p className={nested ? "text-sm" : "my-3 text-sm"}>
      <span className="text-muted-foreground">{input.label}: </span>
      {input.value || "—"}
    </p>
  );
}

function Field({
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
