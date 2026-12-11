import { useState } from "react";

import { SpacePicker } from "@/web/components/notes/space-picker";
import { Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { useNotes } from "@/web/hooks/notes.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useSpaceNames } from "@/web/hooks/spaces.hook";
import { useWide } from "@/web/hooks/wide.hook";
import { NO_SPACE, spaceChoices } from "@/web/lib/groups";

/**
 * Which Space the notes keep to (#25): All, each Space the search holds notes in, or the notes in
 * none. Shown only when there are two to choose between. Its choices come from the search in
 * every Space (the list it showed before a Space was chosen, so cached), so choosing one keeps
 * the others; the server narrows (`space=`), and the address keeps it. A track of more than a few
 * would run off the toolbar: past that they are a list to search.
 */
export function SpaceTrack() {
  const { asked, limit, space, setSpace } = useSearch();
  const { notes } = useNotes(asked, limit);
  const choices = spaceChoices(notes, useSpaceNames(), space, asked.trim() === "");
  const most = useWide() ? 4 : 2;
  // Choosing a Space starts the list again from its first page, which may hold notes of fewer
  // Spaces: a picker chosen from stays one for that search, rather than go from under the choice.
  const [pickedFor, setPickedFor] = useState<string | null>(null);
  if (!choices) return null;
  const choice = {
    value: space ?? "",
    onValueChange: (next: string) => setSpace(next || null),
  };
  if (choices.spaces.length > most || pickedFor === asked) {
    const onValueChange = (next: string) => {
      setPickedFor(asked);
      choice.onValueChange(next);
    };
    return <SpacePicker choices={choices} value={choice.value} onValueChange={onValueChange} />;
  }
  return (
    // Short of room, its names are cut short rather than run past its end.
    <Segmented aria-label="Space" className="max-w-full flex-initial" {...choice}>
      <SegmentedItem value="">All</SegmentedItem>
      {choices.spaces.map((s) => (
        <SegmentedItem key={s.id} value={s.id} className="max-w-40 shrink">
          <span className="min-w-0 truncate">{s.label}</span>
        </SegmentedItem>
      ))}
      {choices.none && <SegmentedItem value="none">{NO_SPACE}</SegmentedItem>}
    </Segmented>
  );
}
