import { Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { FilterSelect } from "@/web/components/shell/select";
import { useNotes } from "@/web/hooks/notes.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useSpaceNames } from "@/web/hooks/spaces.hook";
import { useWide } from "@/web/hooks/wide.hook";
import { NO_SPACE, spaceChoices } from "@/web/lib/groups";
import { t } from "@/web/lib/lang";

/**
 * Which Space the notes keep to: All, each Space the search holds notes in, or the notes in
 * none. Shown only when there are two to choose between. Its choices come from the search in
 * every Space, as far as it was read before one was chosen (so cached): choosing one keeps the
 * others; the server narrows (`space=`), and the address keeps it. A track of more than a few
 * would run off the toolbar: past that they are a list to search.
 */
export function SpaceTrack() {
  const { asked, reached, space, setSpace } = useSearch();
  const { notes } = useNotes(asked, reached);
  const choices = spaceChoices(notes, useSpaceNames(), space, asked.trim() === "");
  const most = useWide() ? 4 : 2;
  if (!choices) return null;
  const choice = {
    value: space ?? "",
    onValueChange: (next: string) => setSpace(next || null),
  };
  if (choices.spaces.length > most) {
    return (
      <FilterSelect
        label={t.notes.spaceLabel}
        popupLabel={t.notes.pickSpace}
        listLabel={t.notes.spaces}
        allOption={{ label: t.notes.allSpaces, triggerLabel: t.notes.anySpace }}
        options={choices.spaces.map((s) => ({ value: s.id, label: s.label }))}
        pinnedOption={choices.none ? { value: "none", label: NO_SPACE } : undefined}
        search={{ label: t.notes.findSpace, empty: t.notes.noSpaceCalled }}
        {...choice}
      />
    );
  }
  return (
    // Short of room, its names are cut short rather than run past its end.
    <Segmented aria-label={t.notes.space} className="max-w-full flex-initial" {...choice}>
      <SegmentedItem value="">{t.notes.anySpace}</SegmentedItem>
      {choices.spaces.map((s) => (
        <SegmentedItem key={s.id} value={s.id} className="max-w-40 shrink">
          <span className="min-w-0 truncate">{s.label}</span>
        </SegmentedItem>
      ))}
      {choices.none && <SegmentedItem value="none">{NO_SPACE}</SegmentedItem>}
    </Segmented>
  );
}
