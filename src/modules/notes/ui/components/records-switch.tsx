import { includeRecords } from "@/modules/notes/ui/helpers/records";
import { useCount } from "@/modules/notes/ui/hooks/notes.hook";
import { useSearch } from "@/modules/search/ui/hooks/search.hook";
import { Switch } from "@/shared/ui/components/controls/switch";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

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
