import { Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { useNotes } from "@/web/hooks/notes.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useSpaceNames } from "@/web/hooks/spaces.hook";
import { NO_SPACE, spaceChoices } from "@/web/lib/groups";

/**
 * Which Space the notes keep to (#25): All, each Space the search holds notes in, or the notes in
 * none. Shown only when there are two to choose between. Its choices come from the search in
 * every Space (the list it showed before a Space was chosen, so cached), so choosing one keeps
 * the others; the server narrows (`space=`), and the address keeps it.
 */
export function SpaceTrack() {
  const { asked, limit, space, setSpace } = useSearch();
  const { notes } = useNotes(asked, limit);
  const choices = spaceChoices(notes, useSpaceNames(), space);
  if (!choices) return null;
  return (
    <Segmented
      aria-label="Space"
      className="max-w-full overflow-x-auto"
      value={space ?? ""}
      onValueChange={(next) => setSpace(next || null)}
    >
      <SegmentedItem value="">All</SegmentedItem>
      {choices.spaces.map((s) => (
        <SegmentedItem key={s.id} value={s.id} className="max-w-40 truncate">
          {s.label}
        </SegmentedItem>
      ))}
      {choices.none && <SegmentedItem value="none">{NO_SPACE}</SegmentedItem>}
    </Segmented>
  );
}
