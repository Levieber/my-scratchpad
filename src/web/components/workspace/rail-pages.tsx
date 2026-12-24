import { ChevronRightIcon, FileTextIcon, FolderIcon, ListIcon } from "lucide-react";

import { isRecordPage } from "@/modules/notes/domain/records";
import { NoteContextMenu, NoteMenu } from "@/web/components/notes/note-menu";
import { DisclosureButton } from "@/web/components/shell/disclosure-button";
import { RailBranch, RailMore, RailNote } from "@/web/components/shell/rail-branch";
import { RailGroup } from "@/web/components/shell/rail-group";
import { RailItem } from "@/web/components/shell/rail-item";
import { openNote, useEditor } from "@/web/hooks/editor.hook";
import { useCount } from "@/web/hooks/notes.hook";
import { togglePage, usePageOpen } from "@/web/hooks/open-pages.hook";
import { CUT_SHORT, cutShort, useSubpages } from "@/web/hooks/pages.hook";
import { usePath } from "@/web/hooks/path.hook";
import { useRailGroup } from "@/web/hooks/rail-group.hook";
import { usePage } from "@/web/hooks/route.hook";
import { useOpenAs } from "@/web/hooks/show-notes.hook";
import type { Note } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { railChildren } from "@/web/lib/rail-tree";
import { hrefOf } from "@/web/lib/routes";
import { cn } from "@/web/lib/utils";

/**
 * The pages at the top (notes with notes under them), each opening onto what is under it, as the
 * Pages layout does. Nothing while there are none: a list of plain notes is the list's.
 */
export function RailPages() {
  const { notes: pages } = useSubpages(null, { pages: true });
  const group = useRailGroup("pages");
  const { open, current } = useEditor();
  const shown = usePage() === "notes" && open ? current : null;
  const above = usePath(shown);
  if (pages.length === 0) return null;
  const trail = shown ? [...above, shown] : above;
  return (
    <RailGroup label={t.shell.pages} count={pages.length} {...group}>
      {pages.map((n) => (
        <PageItem key={n.id} note={n} trail={trail} />
      ))}
      {cutShort(pages) && <RailNote>{CUT_SHORT}</RailNote>}
    </RailGroup>
  );
}

/** `trail`: the open note, under the pages it is in from the top down; none open, nothing. */
type InTree = { trail: readonly Note[] };

function PageItem({ note: n, trail }: InTree & { note: Note }) {
  const open = usePageOpen(n.id);
  // A page of records opens onto no tree: its entries are counted, and a click lists them.
  const records = isRecordPage(n) && n.subpages > 0;
  const isPage = n.subpages > 0 && !records;
  // Every entry at any depth, as the notes under the page are for the search `in:`.
  const entries = useCount(records ? `in:${n.id}` : null);
  return (
    <>
      <NoteContextMenu note={n} className="min-w-0">
        <RailItem
          href={hrefOf({ page: "notes", q: "", layout: null, note: n.id })}
          icon={records ? <ListIcon /> : isPage ? <FolderIcon /> : <FileTextIcon />}
          {...(records && entries !== undefined && { count: entries })}
          current={trail.at(-1)?.id === n.id}
          before={
            isPage ? (
              <DisclosureButton
                size="icon-xs"
                className="flex-none text-muted-foreground"
                aria-expanded={open}
                label={t.notes.togglePages(open, n.title)}
                onClick={() => togglePage(n.id)}
              >
                <ChevronRightIcon className={cn("transition-transform", open && "rotate-90")} />
              </DisclosureButton>
            ) : (
              // Lined up with the pages that can open.
              <span className="size-6 flex-none" />
            )
          }
          after={<NoteMenu note={n} size="icon-xs" followFocus={false} className="flex-none" />}
          onNavigate={() => {
            void openNote(n.id);
          }}
        >
          {n.title}
        </RailItem>
      </NoteContextMenu>
      {open && !records && <Under parent={n} trail={trail} />}
    </>
  );
}

function Under({ parent, trail }: InTree & { parent: Note }) {
  const { notes } = useSubpages(parent.id);
  const on = trail.find((n) => n.parent_id === parent.id);
  // Past what the server sends of a huge page, the open note is known only from being open.
  const kept = notes.find((n) => n.id === on?.id) ?? (cutShort(notes) ? on : undefined);
  const shown = railChildren(notes, kept);
  if (shown.length === 0) return null;
  return (
    <RailBranch>
      {shown.map((n) => (
        <PageItem key={n.id} note={n} trail={trail} />
      ))}
      {notes.length > shown.length && <ViewAll page={parent} />}
    </RailBranch>
  );
}

/** Everything under `page`, as the list: it counts what it opens onto, at any depth. */
function ViewAll({ page }: { page: Note }) {
  const q = `in:${page.id}`;
  const count = useCount(q);
  const openAs = useOpenAs();
  return (
    <RailMore
      href={hrefOf({ page: "notes", q, layout: "list" })}
      // The page's notes, whichever Space the list kept to.
      onNavigate={() => openAs(q, "list", null)}
    >
      {t.shell.viewAll(count, page.title)}
    </RailMore>
  );
}
