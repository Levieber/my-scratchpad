import { PropertyValue } from "@/web/components/notes/property-values";
import { usePropertyContext } from "@/web/hooks/view-properties.hook";
import type { Note } from "@/web/lib/api";
import { shownProperty } from "@/web/lib/view-properties";

/** A note's value of a property column, coloured when it is the deadline; empty without one. */
export function PropertyCell({ note, name }: { note: Note; name: string }) {
  const shown = shownProperty(note, name, usePropertyContext());
  return shown ? <PropertyValue shown={shown} /> : null;
}
