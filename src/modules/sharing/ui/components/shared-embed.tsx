import { LockIcon } from "lucide-react";

import type { SharedNote } from "@/app/ui/helpers/api";
import { sharedListed } from "@/modules/sharing/ui/helpers/shared-note";
import { shownLayout, TABLE_COLUMNS } from "@/modules/views/domain/layouts";
import { NoteLayout } from "@/modules/views/ui/components/note-layout";
import { NotesSortPicker } from "@/modules/views/ui/components/sort-picker";
import { usePageOptions } from "@/modules/views/ui/hooks/view-option.hook";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

// A visitor isn't told who wrote a note.
// Nor which tags a note has: only the ones the view displays are sent.
const COLUMNS = TABLE_COLUMNS.filter((c) => c !== "author" && c !== "tags");

const NONE: SharedNote["embeds"][number] = { ref: -1, layout: null, options: {}, notes: [] };

/**
 * An embedded view on a shared note's page: the notes it shows that are shared too, in its layout,
 * read-only, each a link to its own page. The others stay out, and nothing says how many there
 * were.
 */
export function SharedEmbed({
  found,
  nested = false,
}: {
  found: SharedNote["embeds"][number] | undefined;
  nested?: boolean;
}) {
  // The server sends the options the block and its view settle on, and the layout.
  const shown = found ?? NONE;
  const options = usePageOptions(shown.options);
  return (
    <section
      aria-label={t.visitor.embeddedView}
      className={cn(
        "min-w-0 rounded-lg border border-border bg-background p-2.5 text-base/normal max-wide:p-2",
        !nested && "my-3",
      )}
    >
      {shown.notes.length === 0 ? (
        <ListMessage className="flex items-center gap-1.5 p-1">
          <LockIcon className="size-3.5 shrink-0" aria-hidden />
          {t.visitor.viewNotShared}
        </ListMessage>
      ) : (
        <>
          {shown.notes.length > 1 && (
            <div className="mb-2 flex justify-end print:hidden">
              <NotesSortPicker options={options} notes={shown.notes} columns={COLUMNS} />
            </div>
          )}
          <NoteLayout
            layout={shownLayout(shown.layout).layout}
            listed={sharedListed(shown.notes)}
            settings={{
              editable: false,
              // Its page, which sharedListed keeps as the note's id.
              link: (n) => n.id,
              sections: false,
              roomy: false,
              compact: true,
              totals: shown.totals ?? null,
              columns: COLUMNS,
              options,
            }}
          />
        </>
      )}
    </section>
  );
}
