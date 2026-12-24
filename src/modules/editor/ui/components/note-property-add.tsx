// Adding a property by name: a name already in use keeps its type, and a new one asks for one.
import { useRef, useState } from "react";

import { suggestionsFor } from "@/modules/editor/ui/components/note-property-fields";
import type { PropertyUse, Value } from "@/modules/properties/domain/properties";
import { Button } from "@/shared/ui/components/controls/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/components/controls/combobox";
import { Select } from "@/shared/ui/components/controls/select";
import { t } from "@/shared/ui/helpers/lang";

export type Kind = Value["type"];

const KINDS: { value: Kind; label: string }[] = [
  { value: "text", label: t.properties.text },
  { value: "number", label: t.properties.number },
  { value: "money", label: t.properties.money },
  { value: "date", label: t.properties.date },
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
      openOnFocus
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
        {existing ? (
          <span className="flex h-9 shrink-0 items-center rounded-md border border-input px-2.5 font-normal text-muted-foreground shadow-xs dark:bg-input/15">
            {KINDS.find((k) => k.value === existing.types[0])?.label ?? t.properties.text}
          </span>
        ) : (
          <Select
            label={t.properties.type}
            popupLabel={t.properties.pickType}
            listLabel={t.properties.types}
            options={KINDS}
            value={askedKind}
            onValueChange={(next) => setAskedKind(next as Kind)}
          />
        )}
        <div ref={anchor} className="min-w-0 flex-1">
          <ComboboxInput
            aria-label={t.properties.name}
            placeholder={t.properties.add}
            className="h-9 w-full min-w-0"
          />
        </div>
        <Button type="submit" variant="outline" size="sm" className="h-9" disabled={!name}>
          {t.common.add}
        </Button>
        <ComboboxContent container={anchor} aria-label={t.properties.names}>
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
