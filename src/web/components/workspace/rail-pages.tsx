import { ChevronRightIcon, FileTextIcon, FolderIcon } from "lucide-react";

import { DisclosureButton } from "@/web/components/shell/disclosure-button";
import { RailGroup, RailItem, RailNote } from "@/web/components/shell/rail-item";
import { openNote, useEditor } from "@/web/hooks/editor.hook";
import { togglePage, usePageOpen } from "@/web/hooks/open-pages.hook";
import { CUT_SHORT, cutShort, useSubpages } from "@/web/hooks/pages.hook";
import { usePage } from "@/web/hooks/route.hook";
import { toNotes } from "@/web/hooks/show-notes.hook";
import type { Note } from "@/web/lib/api";
import { hrefOf } from "@/web/lib/routes";
import { cn } from "@/web/lib/utils";

/**
 * The pages at the top (notes with notes under them), each opening onto what is under it, as the
 * Pages layout does. Nothing while there are none: a list of plain notes is the list's.
 */
export function RailPages() {
  const pages = useSubpages(null, { pages: true });
  if (pages.length === 0) return null;
  return (
    <RailGroup label="Pages">
      {pages.map((n) => (
        <PageItem key={n.id} note={n} depth={0} />
      ))}
      {cutShort(pages) && <RailNote>{CUT_SHORT}</RailNote>}
    </RailGroup>
  );
}

function PageItem({ note: n, depth }: { note: Note; depth: number }) {
  const open = usePageOpen(n.id);
  const page = usePage();
  const { open: noteOpen, current } = useEditor();
  const isPage = n.subpages > 0;
  return (
    <>
      <RailItem
        href={hrefOf({ page: "notes", q: "", layout: null, note: n.id })}
        icon={isPage ? <FolderIcon /> : <FileTextIcon />}
        depth={depth}
        current={page === "notes" && noteOpen && current?.id === n.id}
        before={
          isPage ? (
            <DisclosureButton
              size="icon-xs"
              className="flex-none text-muted-foreground"
              aria-expanded={open}
              label={`${open ? "Close" : "Open"} the pages under "${n.title}"`}
              onClick={() => togglePage(n.id)}
            >
              <ChevronRightIcon className={cn("transition-transform", open && "rotate-90")} />
            </DisclosureButton>
          ) : (
            // Lined up with the pages that can open.
            <span className="size-6 flex-none" />
          )
        }
        onNavigate={() => {
          toNotes();
          void openNote(n.id);
        }}
      >
        {n.title}
      </RailItem>
      {open && <Under parent={n.id} depth={depth + 1} />}
    </>
  );
}

function Under({ parent, depth }: { parent: string; depth: number }) {
  const notes = useSubpages(parent);
  return (
    <>
      {notes.map((n) => (
        <PageItem key={n.id} note={n} depth={depth} />
      ))}
      {cutShort(notes) && <RailNote depth={depth}>{CUT_SHORT}</RailNote>}
    </>
  );
}
