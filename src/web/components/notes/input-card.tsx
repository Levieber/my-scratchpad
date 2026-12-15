import type { PadInputData } from "@/shared/components";
import { Field } from "@/web/components/notes/inputs-bar";
import { useNoteInputs } from "@/web/components/notes/note-inputs";
import { t } from "@/web/lib/lang";

/**
 * A `pad-input` block as a field in the note: leaving it saves its value in the block, so the note
 * keeps its history and every view and total of the note reads the new value. In a note that can't
 * be edited the value is shown, not asked for.
 */
export function InputCard({ input }: { input: PadInputData }) {
  const { set } = useNoteInputs();
  return set ? (
    <form
      aria-label={t.properties.inputsRegion}
      className="my-3"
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
    <p className="my-3 text-sm">
      <span className="text-muted-foreground">{input.label}: </span>
      {input.value || "—"}
    </p>
  );
}
