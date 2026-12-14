// Adding a property by name: a name already in use keeps its type, and a new one asks for one.
import { useState } from "react";

import type { PropertyUse, Value } from "@/shared/properties";
import { Suggestions, MAX_SUGGESTIONS } from "@/web/components/editor/note-property-fields";
import { Button } from "@/web/components/shell/button";
import { ChoicePicker } from "@/web/components/shell/choice-picker";
import { GROUP_INPUT, InputGroup } from "@/web/components/shell/input-group";
import { Input } from "@/web/components/shell/text-input";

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
  const name = nameOf(text);
  const existing = known.find((p) => p.name === name);
  // Suggestions only for what is typed: an empty box would list every name in use.
  const matches = name
    ? known.filter((p) => p.name.includes(name) && p.name !== name).slice(0, MAX_SUGGESTIONS)
    : [];
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name) return;
        onAdd(name, existing?.types[0] ?? askedKind);
        setText("");
      }}
    >
      <div className="flex items-center gap-2">
        <InputGroup className="flex-1">
          <Input
            aria-label="Property name"
            placeholder="Add property…"
            className={GROUP_INPUT}
            value={text}
            onValueChange={setText}
          />
          {name && !existing && (
            <ChoicePicker
              variant="addon"
              words={TYPE_WORDS}
              choices={KINDS.map((k) => ({ id: k.id, label: k.label }))}
              value={askedKind}
              onValueChange={(next) => setAskedKind(next as Kind)}
            />
          )}
        </InputGroup>
        <Button type="submit" variant="outline" size="sm" className="h-9" disabled={!name}>
          Add
        </Button>
      </div>
      <Suggestions
        label="Property names"
        items={matches.map((p) => p.name)}
        onPick={(picked) => setText(picked)}
      />
    </form>
  );
}
