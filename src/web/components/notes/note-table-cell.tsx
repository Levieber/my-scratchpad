import type { TableColumn } from "@/shared/layouts";
import { NoteMarks, Progress } from "@/web/components/notes/note-meta";
import { NoteOpen } from "@/web/components/notes/note-open";
import { ParentPage } from "@/web/components/notes/parent-page";
import { CoverButton } from "@/web/components/shell/clickable-card";
import type { Note } from "@/web/lib/api";
import { ago } from "@/web/lib/listing";

/** A note's value in `column`, as the table shows it. */
export function Cell({
  note: n,
  column,
  inPinned,
}: {
  note: Note;
  column: TableColumn;
  inPinned: boolean;
}) {
  switch (column) {
    case "title":
      return (
        <>
          <CoverButton
            // A target's height in the row's own, which the text's line alone isn't.
            className="-my-1 py-1 after:rounded-none"
            render={<NoteOpen note={n} />}
          >
            <NoteMarks note={n} inPinned={inPinned} />
            {n.title}
          </CoverButton>
          <span className="block text-xs text-muted-foreground">
            <ParentPage note={n} />
          </span>
        </>
      );
    case "tags":
      return n.tags.length ? `#${n.tags.join(" #")}` : null;
    case "progress":
      return <Progress note={n} />;
    case "updated":
      return ago(n.updated_at);
    case "author":
    case "kind":
      return n[column];
  }
}
