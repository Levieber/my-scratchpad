// Adding a property by name: a name already in use keeps its type, and a new one asks for one.
import { useState } from "react";

import type { PropertyUse, Value } from "@/shared/properties";
import { Suggestions, MAX_SUGGESTIONS } from "@/web/components/editor/note-property-fields";
import { Button } from "@/web/components/shell/button";
import { Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { Input } from "@/web/components/shell/text-input";

export type Kind = Value["type"];

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "text", label: "Text" },
  { kind: "number", label: "Number" },
  { kind: "money", label: "Money" },
  { kind: "date", label: "Date" },
];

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
        <Input
          aria-label="Property name"
          placeholder="Add property…"
          className="h-9 min-w-0 flex-1"
          value={text}
          onValueChange={setText}
        />
        <Button type="submit" variant="outline" size="sm" className="h-9" disabled={!name}>
          Add
        </Button>
      </div>
      <Suggestions
        label="Property names"
        items={matches.map((p) => p.name)}
        onPick={(picked) => setText(picked)}
      />
      {name && !existing && (
        <Segmented<Kind>
          aria-label="Type"
          value={askedKind}
          onValueChange={(next) => setAskedKind(next)}
        >
          {KINDS.map((k) => (
            <SegmentedItem key={k.kind} value={k.kind}>
              {k.label}
            </SegmentedItem>
          ))}
        </Segmented>
      )}
    </form>
  );
}
