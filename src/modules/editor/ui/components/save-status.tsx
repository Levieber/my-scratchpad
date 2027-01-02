import type { SaveState } from "@/modules/editor/ui/helpers/draft";
import { ToneIcon, type Tone } from "@/shared/ui/components/messages/notice";
import { cn } from "@/shared/ui/helpers/utils";
import { wholeId } from "@/shared/ui/helpers/whole-id";

/** How each state of a save is told: by its icon as well as its words (the debounce says nothing yet). */
const TONES: Partial<Record<SaveState, Tone>> = {
  saving: "working",
  saved: "success",
  local: "warning",
  merged: "warning",
  conflict: "warning",
  error: "error",
};

/**
 * What the footer says about the open note's save: the title, the text, a property or a tag, since
 * all of them are edits of the note. One announced line, its room kept so the footer never moves.
 */
export function SaveStatus({ state, label }: { state: SaveState; label: string }) {
  const tone = TONES[state];
  return (
    <output
      data-slot="pad-save-status"
      data-state={state || undefined}
      className={cn("flex min-h-4.5 min-w-0 items-center gap-1.5", tone && "justify-end")}
    >
      {tone && <ToneIcon tone={tone} compact />}
      <span className="min-w-0 wrap-break-word">{wholeId(label)}</span>
    </output>
  );
}
