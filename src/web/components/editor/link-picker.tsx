// The notes a `[[` in the Write view can link to, as a list under the toolbar: picking one writes
// `[[id|Title]]`, which keeps pointing at the note after a rename (#27).
import type { Note } from "@/web/lib/api";
import { cn } from "@/web/lib/utils";

export function LinkPicker({
  notes,
  active,
  onPick,
  low,
}: {
  notes: readonly Note[];
  active: number;
  onPick: (note: Note) => void;
  /** At the bottom of the text, when the caret is in its top half. */
  low: boolean;
}) {
  return (
    <ul
      aria-label="Link to a note"
      className={cn(
        "absolute inset-x-4 z-20 max-h-64 list-none overflow-y-auto rounded-md bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 max-wide:inset-x-2",
        low ? "bottom-0" : "top-0",
      )}
    >
      {notes.map((n, i) => (
        <li key={n.id}>
          <button
            type="button"
            tabIndex={-1}
            aria-current={i === active}
            // The textarea keeps focus, and with it the cursor the link is written at.
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(n);
            }}
            className={cn(
              "block w-full truncate rounded-sm px-2 py-1.5 text-left text-sm",
              i === active && "bg-accent text-accent-foreground",
            )}
          >
            {n.title}
          </button>
        </li>
      ))}
    </ul>
  );
}
