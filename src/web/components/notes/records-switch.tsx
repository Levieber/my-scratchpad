import { Switch } from "@/web/components/shell/switch";
import { useCount } from "@/web/hooks/notes.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useStore } from "@/web/hooks/store.hook";
import { t } from "@/web/lib/lang";
import { includeRecords } from "@/web/lib/records";

/**
 * Brings the notes under pages of records into the everyday list, which leaves them out. Shown only
 * where it changes something: the list with no search, in a workspace that has such a page.
 */
export function RecordsSwitch() {
  const { q } = useSearch();
  const pages = useCount(q === "" ? "#kind:records" : null);
  const on = useStore(includeRecords);
  if (!pages) return null;
  return (
    <Switch
      value={on}
      onValueChange={(next) => includeRecords.set(next)}
      label={t.notes.includeRecords}
      title={t.notes.includeRecordsHint}
      fieldClassName="ml-auto"
    />
  );
}
