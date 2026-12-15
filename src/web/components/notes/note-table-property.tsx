import { usePropertyContext } from "@/web/components/notes/property-context";
import { PropertyValue } from "@/web/components/notes/property-values";
import type { Note } from "@/web/lib/api";
import { shownProperty } from "@/web/lib/view-properties";

/** A note's value of a property column, highlighted by the rule it meets; empty without one. */
export function PropertyCell({ note, name }: { note: Note; name: string }) {
  const shown = shownProperty(note, name, usePropertyContext());
  return shown ? <PropertyValue shown={shown} /> : null;
}
