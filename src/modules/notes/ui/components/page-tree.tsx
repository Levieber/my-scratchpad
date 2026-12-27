import { ChevronRightIcon, FileTextIcon, FolderIcon } from "lucide-react";

import type { Note } from "@/app/ui/helpers/api";
import type { Listed } from "@/app/ui/hooks/listed.hook";
import { ListEnd } from "@/modules/notes/ui/components/list-end";
import { NoteContextMenu, NoteMenu } from "@/modules/notes/ui/components/note-menu";
import { AuthorBadge, NoteMarks } from "@/modules/notes/ui/components/note-meta";
import { NoteOpen } from "@/modules/notes/ui/components/note-open";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { useCount } from "@/modules/notes/ui/hooks/notes.hook";
import { CUT_SHORT, cutShort, useSubpages } from "@/modules/notes/ui/hooks/pages.hook";
import { useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { sortOfOption } from "@/modules/views/domain/sorting";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { Row } from "@/shared/ui/components/content/row";
import { DisclosureButton } from "@/shared/ui/components/controls/disclosure-button";
import { PageSection } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { togglePage, usePageOpen } from "@/shared/ui/hooks/open-pages.hook";

/**
 * The notes as pages under pages. Without a search, from the pages at the top; with one, its
 * results, each opening onto what is under it. A page's notes load when it is opened, among your
 * own notes: a shared note's page can't ask for them, so it shows its results alone. On the
 * notes' own page it is a part of the page (`PageSection`), as the list's groups are.
 */
export function PageTree({ listed }: { listed: Listed }) {
  return useLayoutSettings().sections ? <Counted listed={listed} /> : <Tree listed={listed} />;
}

/**
 * The tree under its label, which says how many rows start it: a search's count from the server,
 * as the rail's are, not the page of results loaded so far; the pages at the top as loaded, with
 * a "+" when the server stopped short of them all.
 */
function Counted({ listed }: { listed: Listed }) {
  const { searching } = listed;
  const asked = useSearchValue((s) => s.asked);
  const space = useSearchValue((s) => s.space);
  const found = useCount(searching ? asked : null, space);
  const { notes: atTop } = useSubpages(null, { enabled: !searching });
  const count = searching ? found : atTop.length;
  const more = !searching && cutShort(atTop) ? "+" : "";
  return (
    <PageSection title={count ? t.notes.pagesCount(`${count}${more}`) : t.shell.pages}>
      <Tree listed={listed} />
    </PageSection>
  );
}

function Tree({ listed }: { listed: Listed }) {
  const { searching, top, rest, currentId } = listed;
  return (
    <>
      <ul aria-label={t.shell.pages} className="flex flex-col gap-1.5">
        {searching ? (
          [...top, ...rest].map((n) => (
            <PageNode key={n.id} note={n} depth={0} currentId={currentId} />
          ))
        ) : (
          <Branch parent={null} depth={0} currentId={currentId} />
        )}
      </ul>
      {searching && <ListEnd listed={listed} standIn="rows" />}
    </>
  );
}

function Branch({
  parent,
  depth,
  currentId,
}: {
  parent: string | null;
  depth: number;
  currentId: string | undefined;
}) {
  // The pages under a page are in the view's order too, each page's own notes asked in it.
  const sort = sortOfOption(useLayoutSettings().options.get("sort"));
  const { notes, answered } = useSubpages(parent, { sort });
  if (!answered)
    return (
      <li>
        <Loading shape="rows" />
      </li>
    );
  if (parent === null && notes.length === 0)
    return <ListMessage render={<li />}>{t.notes.noNotes}</ListMessage>;
  return (
    <>
      {notes.map((n) => (
        <PageNode key={n.id} note={n} depth={depth} currentId={currentId} />
      ))}
      {cutShort(notes) && <ListMessage render={<li />}>{CUT_SHORT}</ListMessage>}
    </>
  );
}

function PageNode({
  note: n,
  depth,
  currentId,
}: {
  note: Note;
  depth: number;
  currentId: string | undefined;
}) {
  const { editable } = useLayoutSettings();
  const open = usePageOpen(n.id) && editable;
  const current = currentId === n.id;
  const Icon = n.subpages > 0 ? FolderIcon : FileTextIcon;
  const rowStyle = { "--depth": Math.min(depth, 6) } as React.CSSProperties;
  const rowClass =
    "ml-[calc(var(--depth)*1.5rem)] flex items-center gap-1 py-0.5 pr-1 pl-1 max-wide:ml-[calc(var(--depth)*0.75rem)]";
  const rowContent = (
    <>
      {editable && n.subpages > 0 ? (
        <Hint label={open ? t.notes.hidePagesUnder : t.notes.showPagesUnder}>
          <DisclosureButton
            size="icon-sm"
            className="text-muted-foreground"
            aria-expanded={open}
            aria-label={t.notes.togglePages(open, n.title)}
            onClick={() => togglePage(n.id)}
          >
            <ChevronRightIcon className={cn("transition-transform", open && "rotate-90")} />
          </DisclosureButton>
        </Hint>
      ) : (
        // Lined up with the pages that can open; a shared note's open none.
        editable && <span className="size-8 flex-none" />
      )}
      {/* Beside the title on a wide screen; under it on a phone, so a title keeps its room. */}
      <div className="flex min-w-0 flex-1 items-center gap-x-2 max-wide:flex-wrap">
        <NoteOpen
          note={n}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-sm wrap-anywhere focus-ring-inset max-wide:basis-full"
          aria-current={current}
        >
          <Icon className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
          <span className={cn("min-w-0", (current || depth === 0) && "font-semibold")}>
            <NoteMarks note={n} inPinned={false} />
            {n.title}
          </span>
        </NoteOpen>
        {/* How many pages are under it, or, with none, when it last changed. */}
        <span className="flex flex-none items-center gap-1.5 text-xs text-muted-foreground tabular-nums max-wide:pb-1.5 max-wide:pl-7.5">
          <AuthorBadge note={n} />
          {n.subpages > 0 ? t.notes.subpageCount(n.subpages) : ago(n.updated_at)}
        </span>
      </div>
      {editable && <NoteMenu note={n} />}
    </>
  );
  return (
    <li>
      {editable ? (
        <NoteContextMenu
          note={n}
          // Each level a framed row inset under its page; deep trees stop indenting past a few
          // levels, so a phone keeps room for the title.
          render={<Row framed current={current} style={rowStyle} className={rowClass} />}
        >
          {rowContent}
        </NoteContextMenu>
      ) : (
        <Row framed current={current} style={rowStyle} className={rowClass}>
          {rowContent}
        </Row>
      )}
      {open && (
        <ul className="mt-1.5 flex flex-col gap-1.5">
          <Branch parent={n.id} depth={depth + 1} currentId={currentId} />
        </ul>
      )}
    </li>
  );
}
