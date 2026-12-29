// A note's properties: a button beside the tags field opens a drawer with one row per property, each
// with its own input. Every change is an ordinary tag edit of the note (properties/ui/helpers/note-properties.ts).
import { SlidersHorizontalIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { timeZone } from "@/app/ui/helpers/time-zone";
import { withRoles } from "@/modules/access/domain/roles";
import { AddProperty, type Kind } from "@/modules/editor/ui/components/note-property-add";
import {
  MoneyField,
  NumberField,
  TextField,
} from "@/modules/editor/ui/components/note-property-fields";
import { session } from "@/modules/editor/ui/helpers/session";
import { useEditor } from "@/modules/editor/ui/hooks/editor.hook";
import { useProperties } from "@/modules/notes/ui/hooks/notes.hook";
import { readValue } from "@/modules/properties/domain/properties";
import { propertyRows, setPropertyTag } from "@/modules/properties/ui/helpers/note-properties";
import { Button } from "@/shared/ui/components/controls/button";
import { DateField } from "@/shared/ui/components/controls/date-field";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { DialogHeader, DialogTitle } from "@/shared/ui/components/overlays/dialog";
import { Drawer, DrawerContent } from "@/shared/ui/components/overlays/drawer";
import { t } from "@/shared/ui/helpers/lang";

const setTags = (tags: string) => session.edit({ tags });

function PropertyRow({
  name,
  value,
  kind,
  suggestions,
  onSet,
  onRemove,
}: {
  name: string;
  value: string;
  kind: Kind;
  suggestions: readonly string[];
  onSet: (value: string) => void;
  onRemove: () => void;
}) {
  // The kind a row opened with: typing a date into a text property mustn't swap its field away.
  const [shown] = useState(kind);
  return (
    <div data-slot="pad-property" className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">{name}</span>
        <IconButton label={t.properties.remove(name)} size="icon-sm" onClick={onRemove}>
          <XIcon />
        </IconButton>
      </div>
      {shown === "date" && (
        <DateField
          label={name}
          value={value}
          timeZone={timeZone()}
          onValueChange={onSet}
          className="w-full"
        />
      )}
      {shown === "number" && <NumberField name={name} value={value} onSet={onSet} />}
      {shown === "money" && <MoneyField name={name} value={value} onSet={onSet} />}
      {shown === "text" && (
        <TextField name={name} value={value} onSet={onSet} suggestions={suggestions} />
      )}
    </div>
  );
}

/**
 * The note's properties: a button with their count, which opens a drawer listing them. Adding is at
 * the drawer's top, so it stays in one place however many there are. Rows of a new property wait
 * for a value.
 */
export function NoteProperties() {
  const { draft, current } = useEditor();
  const used = useProperties();
  const known = useMemo(() => withRoles(used), [used]);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<{ name: string; kind: Kind }[]>([]);
  // The rows belong to one note. A new note gets its id on its first save and keeps its rows (and
  // the field being typed in, whose key is `owner`); any other note starts with none.
  const id = current?.id ?? null;
  const [seen, setSeen] = useState(id);
  const [owner, setOwner] = useState(id ?? "new");
  if (id !== seen) {
    setSeen(id);
    if (!(seen === null && owner === "new")) {
      setOwner(id ?? "new");
      setPending([]);
    }
  }
  const rows = useMemo(() => {
    const stored = propertyRows(draft.tags);
    const names = new Set(stored.map((p) => p.name));
    return [
      ...stored.map((p) => ({ ...p, kind: readValue(p.value).type })),
      ...pending
        .filter((p) => !names.has(p.name))
        .map((p) => ({ name: p.name, value: "", kind: p.kind })),
    ];
  }, [draft.tags, pending]);
  const renderRow = (row: (typeof rows)[number]) => (
    <PropertyRow
      key={`${owner}:${row.name}`}
      name={row.name}
      value={row.value}
      kind={row.kind}
      suggestions={known.find((p) => p.name === row.name)?.values.map((v) => v.value) ?? []}
      onSet={(value) => setTags(setPropertyTag(draft.tags, row.name, value))}
      onRemove={() => {
        setPending((list) => list.filter((p) => p.name !== row.name));
        setTags(setPropertyTag(draft.tags, row.name, null));
      }}
    />
  );
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="h-8 flex-none gap-1.5 px-2.5"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontalIcon aria-hidden="true" />
        <span className="max-wide:sr-only">{t.properties.title}</span>
        {rows.length > 0 && (
          <span className="text-muted-foreground tabular-nums">{rows.length}</span>
        )}
      </Button>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent aria-label={t.properties.title}>
          <DialogHeader className="border-b border-border p-4">
            <DialogTitle>{t.properties.title}</DialogTitle>
          </DialogHeader>
          <div className="border-b border-border p-4">
            <AddProperty
              known={known}
              onAdd={(name, kind) => {
                if (
                  !propertyRows(draft.tags).some((p) => p.name === name) &&
                  !pending.some((p) => p.name === name)
                )
                  setPending((list) => [...list, { name, kind }]);
              }}
            />
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.properties.none}</p>
            ) : (
              rows.map(renderRow)
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
