import { useNotes } from "@/modules/notes/ui/hooks/notes.hook";
import { useSpaceNames } from "@/modules/notes/ui/hooks/spaces.hook";
import { setSpace, useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { NO_SPACE, spaceChoices } from "@/modules/views/ui/helpers/groups";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { FilterSelect } from "@/shared/ui/components/controls/select";
import { t } from "@/shared/ui/helpers/lang";
import { useWide } from "@/shared/ui/hooks/wide.hook";

/**
 * Which Space the notes keep to: All, each Space the search holds notes in, or the notes in
 * none. Shown only when there are two to choose between. Its choices come from the search in
 * every Space, as far as it was read before one was chosen (so cached): choosing one keeps the
 * others; the server narrows (`space=`), and the address keeps it. A track of more than a few
 * would run off the toolbar: past that they are a list to search.
 */
export function SpaceTrack() {
  const asked = useSearchValue((s) => s.asked);
  const reached = useSearchValue((s) => s.reached);
  const space = useSearchValue((s) => s.space);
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
        listLabel={t.home.spaces}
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
