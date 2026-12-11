import { ChevronRightIcon, EllipsisIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/web/components/shell/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/web/components/shell/menu";
import { QuietButton, QuietLinkButton } from "@/web/components/shell/quiet";
import { openNote } from "@/web/hooks/editor.hook";
import { newNote } from "@/web/hooks/focus";
import { useBacklinks, useSubpages } from "@/web/hooks/pages.hook";
import { usePath } from "@/web/hooks/path.hook";
import type { Note } from "@/web/lib/api";

type Crumb = { id: string; title: string; open: () => void };

function CrumbItem({ children }: { children: ReactNode }) {
  return (
    // Short of room, the last gives way first: what is above all the rest keeps up to two fifths.
    <li className="flex min-w-10 items-center gap-x-1 first:not-only:max-w-2/5 first:not-only:shrink-0">
      {children}
      <ChevronRightIcon className="size-3 flex-none" aria-hidden="true" />
    </li>
  );
}

const CrumbLink = ({ crumb }: { crumb: Crumb }) => (
  <CrumbItem>
    <QuietLinkButton className="max-w-80 min-w-0" onClick={crumb.open}>
      {crumb.title}
    </QuietLinkButton>
  </CrumbItem>
);

/** The pages a trail leaves out of sight, from the top down, each opening from a menu. */
function HiddenCrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <Menu onAction={(id) => crumbs.find((c) => c.id === id)?.open()}>
      <MenuTrigger
        render={<Button variant="ghost" size="icon-xs" />}
        aria-label="Hidden pages in path"
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuContent className="w-auto max-w-72 min-w-48">
        {crumbs.map((c) => (
          <MenuItem key={c.id} value={c.id} className="wrap-anywhere">
            {c.title}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

/**
 * A trail of pages from the top down, each followed by a chevron toward what the header names. It
 * keeps to one line however deep it goes: past two pages, those between the first and the last are
 * in a menu.
 */
export function Trail({ crumbs }: { crumbs: Crumb[] }) {
  const [first, ...rest] = crumbs;
  const last = rest.at(-1);
  const hidden = rest.slice(0, -1);
  return (
    <ol className="flex min-w-0 flex-1 flex-nowrap items-center gap-x-1 text-xs text-muted-foreground">
      {first && <CrumbLink key={first.id} crumb={first} />}
      {hidden.length > 0 && (
        <CrumbItem>
          <HiddenCrumbs crumbs={hidden} />
        </CrumbItem>
      )}
      {last && <CrumbLink key={last.id} crumb={last} />}
    </ol>
  );
}

/** The pages above `note`, each opening it. */
export function usePathCrumbs(note: Note | null): Crumb[] {
  return usePath(note).map((page) => ({
    id: page.id,
    title: page.title,
    open: () => void openNote(page.id),
  }));
}

/** The pages above the open note, from the top down; each opens. Nothing for a note at the top. */
export function Breadcrumbs({ note }: { note: Note | null }) {
  const crumbs = usePathCrumbs(note);
  if (!crumbs.length) return null;
  return (
    <nav aria-label="Breadcrumb">
      <Trail crumbs={crumbs} />
    </nav>
  );
}

/** The notes under the open note, each opening, and a new one under it. */
export function Subpages({ note }: { note: Note }) {
  const subpages = useSubpages(note.id, { enabled: note.subpages > 0 });
  return (
    <nav aria-label="Subpages" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {subpages.length > 0 && <span className="text-muted-foreground">Subpages:</span>}
      {subpages.map((page) => (
        <QuietLinkButton key={page.id} className="max-w-56" onClick={() => void openNote(page.id)}>
          {page.title}
        </QuietLinkButton>
      ))}
      <QuietButton onClick={() => newNote("", note.id)}>
        <PlusIcon />
        Subpage
      </QuietButton>
    </nav>
  );
}

/** The notes that link to the open note; nothing when none does. */
export function LinkedFrom({ note }: { note: Note }) {
  const linking = useBacklinks(note);
  if (!linking.length) return null;
  return (
    <nav aria-label="Linked from" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span className="text-muted-foreground">Linked from:</span>
      {linking.map((n) => (
        <QuietLinkButton key={n.id} className="max-w-56" onClick={() => void openNote(n.id)}>
          {n.title}
        </QuietLinkButton>
      ))}
    </nav>
  );
}
