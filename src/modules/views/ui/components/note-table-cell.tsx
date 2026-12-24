import type { Note } from "@/app/ui/helpers/api";
import { AuthorBadge, byAgent, NoteMarks, Progress } from "@/modules/notes/ui/components/note-meta";
import { NoteOpen } from "@/modules/notes/ui/components/note-open";
import { ParentPage } from "@/modules/notes/ui/components/parent-page";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { usePropertyContext } from "@/modules/properties/ui/components/property-context";
import type { TableColumn } from "@/modules/views/domain/layouts";
import { withoutShown } from "@/modules/views/ui/helpers/view-properties";
import { CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";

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
      return <Tags note={n} />;
    case "progress":
      return <Progress note={n} />;
    case "updated":
      return ago(n.updated_at);
    case "author":
      // An agent's name is its badge, as on a card; a person's is plain.
      return byAgent(n) ? <AuthorBadge note={n} /> : n.author;
    default: {
      const unreachable: never = column;
      return unreachable;
    }
  }
}

/** The tags, but the properties the table has a column for. */
function Tags({ note: n }: { note: Note }) {
  const tags = withoutShown(n.tags, usePropertyContext().shown);
  return tags.length ? (
    <span className="flex flex-wrap gap-1 pt-0.5">
      {tags.map((t) => (
        <MetaBadge key={t} variant="muted">
          #{t}
        </MetaBadge>
      ))}
    </span>
  ) : null;
}
