import { useId, useState } from "react";

import type { PadInputData } from "@/modules/blocks/domain/components";
import { useNoteInputs } from "@/modules/blocks/ui/components/note-inputs";
import { isInputValue } from "@/modules/formulas/domain/formula";
import {
  GROUP_INPUT,
  InputGroup,
  InputGroupSign,
  isNegativeText,
  toggleSign,
} from "@/shared/ui/components/controls/input-group";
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
        key={input.name}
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
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  // The field follows its saved value without being rebuilt: leaving it saves, and a rebuild there
  // would lose the press on the sign that left it, and the keyboard's place after each sign.
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
  }
  const bad = !isInputValue(type, draft);
  const save = (next = draft) => {
    if (isInputValue(type, next) && next.trim() !== value.trim()) onSave(next);
  };
  if (type === "number") {
    return (
      <div className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        <label htmlFor={id} className="truncate">
          {label}
        </label>
        <InputGroup className="w-36 max-w-full" invalid={bad || undefined}>
          <InputGroupSign
            label={t.properties.negative(label)}
            negative={isNegativeText(draft)}
            onToggle={() => {
              const next = toggleSign(draft);
              setDraft(next);
              save(next);
            }}
          />
          <Input
            id={id}
            className={GROUP_INPUT}
            type="text"
            inputMode="decimal"
            value={draft}
            aria-invalid={bad || undefined}
            onValueChange={(typed) => setDraft(typed.replace(",", "."))}
            onBlur={() => save()}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
            }}
          />
        </InputGroup>
      </div>
    );
  }
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
      <span className="truncate">{label}</span>
      <Input
        className="w-36 max-w-full"
        type={type === "date" ? "date" : "text"}
        value={draft}
        aria-invalid={bad || undefined}
        onValueChange={setDraft}
        onBlur={() => save()}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
        }}
      />
    </label>
  );
}
