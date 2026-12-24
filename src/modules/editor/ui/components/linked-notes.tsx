import { PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Note } from "@/app/ui/helpers/api";
import { hrefOf, opensElsewhere } from "@/app/ui/helpers/routes";
import { newNote } from "@/app/ui/hooks/focus";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import {
  CUT_SHORT,
  cutShort,
  useBacklinks,
  useSubpages,
} from "@/modules/notes/ui/hooks/pages.hook";
import { useOpenAs } from "@/modules/notes/ui/hooks/show-notes.hook";
import { QuietButton, QuietLink, QuietLinkButton } from "@/shared/ui/components/content/quiet";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { ShowAll } from "@/shared/ui/components/content/show-all";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useShowAll } from "@/shared/ui/hooks/show-all.hook";

/**
 * Notes around the open one, each opening: how many lead, with what can be done about them, so a
 * page of dozens says so (and what comes after it stays in sight) before a few of its links.
 */
function LinkedNotes({
  label,
  notes,
  count = notes.length,
  action,
  open,
}: {
  label: string;
  notes: readonly Note[];
  /** How many there are, when `notes` stops short of them. */
  count?: number;
  /** Beside the count. */
  action?: ReactNode;
  /** Where else to see them, at the line's end. */
  open?: ReactNode;
}) {
  const { shown, cut, toggle } = useShowAll(notes);
  return (
    <nav aria-label={label} className="flex flex-col gap-0.5 text-xs">
      {notes.length === 0 ? (
        <div>{action}</div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-2">
            <SectionLabel className="leading-6">
              {label} · <span className="font-normal tabular-nums">{count}</span>
            </SectionLabel>
            {action}
            <div className="ml-auto flex items-center gap-x-2">
              {cut && <ShowAll all={t.common.showAll(count)} className="last:-mr-2" {...toggle} />}
              {open}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            {shown.map((n) => (
              <QuietLinkButton
                key={n.id}
                // Two to a line on a phone, when there are many.
                className={cn("max-w-56", cut && "max-wide:max-w-[calc(50%-0.375rem)]")}
                onClick={() => void openNote(n.id)}
              >
                {n.title}
              </QuietLinkButton>
            ))}
          </div>
          {toggle.open && count > notes.length && (
            <p className="text-muted-foreground">{CUT_SHORT}</p>
          )}
        </>
      )}
    </nav>
  );
}

/** The notes under the open note, each opening, and a new one under it. */
export function Subpages({ note }: { note: Note }) {
  const { notes: subpages } = useSubpages(note.id, { enabled: note.subpages > 0 });
  const openAs = useOpenAs();
  const under = `in:${note.id}`;
  return (
    <LinkedNotes
      label={t.editor.subpages}
      notes={subpages}
      {...(cutShort(subpages) && { count: Math.max(note.subpages, subpages.length) })}
      action={
        <QuietButton onClick={() => newNote({ parent: note.id })}>
          <PlusIcon />
          {t.editor.subpage}
        </QuietButton>
      }
      open={
        <QuietLink
          href={hrefOf({ page: "notes", q: under, layout: "list" })}
          onClick={(e) => {
            if (opensElsewhere(e)) return;
            e.preventDefault();
            // The page's notes, whichever Space the list kept to.
            openAs(under, "list", null);
          }}
        >
          {t.editor.openInList}
        </QuietLink>
      }
    />
  );
}

/** The notes that link to the open note; nothing when none does. */
export function LinkedFrom({ note }: { note: Note }) {
  const linking = useBacklinks(note);
  return linking.length > 0 && <LinkedNotes label={t.editor.linkedFrom} notes={linking} />;
}
