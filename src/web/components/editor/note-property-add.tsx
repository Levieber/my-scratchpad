// Adding a property by name: a name already in use keeps its type, and a new one asks for one.
import { useRef, useState } from "react";

import type { PropertyUse, Value } from "@/shared/properties";
import { suggestionsFor } from "@/web/components/editor/note-property-fields";
import { Button } from "@/web/components/shell/button";
import { ChoicePicker } from "@/web/components/shell/choice-picker";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/web/components/shell/combobox";
import { GROUP_INPUT, InputGroup } from "@/web/components/shell/input-group";

export type Kind = Value["type"];

const KINDS: { id: Kind; label: string }[] = [
  { id: "text", label: "Text" },
  { id: "number", label: "Number" },
  { id: "money", label: "Money" },
  { id: "date", label: "Date" },
];

const TYPE_WORDS = {
  label: "Type",
  pick: "Pick a type",
  find: "Find a type",
  list: "Types",
  missing: "No type is called",
};

/** A property's name as a tag spells it: no colons or commas, which separate names and values. */
const nameOf = (text: string) => text.trim().toLowerCase().replace(/[:,]/g, "").trim();

/** Adds a property by name: a name already in use keeps its type; a new one asks for one. */
export function AddProperty({
  known,
  onAdd,
}: {
  known: readonly PropertyUse[];
  onAdd: (name: string, kind: Kind) => void;
}) {
  const [text, setText] = useState("");
  const [askedKind, setAskedKind] = useState<Kind>("text");
  const anchor = useRef<HTMLDivElement>(null);
  const name = nameOf(text);
  const existing = known.find((p) => p.name === name);
  const matches = suggestionsFor(
    known.map((p) => p.name),
    name,
  );
  return (
    <Combobox
      items={matches}
      itemToStringValue={(s: string) => s}
      value={text}
      open={matches.length > 0}
      onValueChange={(next) => setText(next)}
    >
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name) return;
          onAdd(name, existing?.types[0] ?? askedKind);
          setText("");
        }}
      >
        <div ref={anchor} className="min-w-0 flex-1">
          <InputGroup>
            <ComboboxInput
              aria-label="Property name"
              placeholder="Add property…"
              className={GROUP_INPUT}
            />
            {existing ? (
              <span className="flex h-full shrink-0 items-center border-e border-input px-2.5 text-muted-foreground">
                {KINDS.find((k) => k.id === existing.types[0])?.label ?? "Text"}
              </span>
            ) : (
              <ChoicePicker
                variant="addon"
                words={TYPE_WORDS}
                choices={KINDS.map((k) => ({ id: k.id, label: k.label }))}
                value={askedKind}
                onValueChange={(next) => setAskedKind(next as Kind)}
              />
            )}
          </InputGroup>
        </div>
        <Button type="submit" variant="outline" size="sm" className="h-9" disabled={!name}>
          Add
        </Button>
        <ComboboxContent container={anchor} aria-label="Property names">
          <ComboboxList>
            {(s: string) => (
              <ComboboxItem key={s} value={s}>
                <span className="min-w-0 truncate">{s}</span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </form>
    </Combobox>
  );
}
