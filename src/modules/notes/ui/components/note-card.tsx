import { lazy, Suspense } from "react";

import type { Note } from "@/app/ui/helpers/api";
import { CardMeta } from "@/modules/notes/ui/components/card-meta";
import { NoteContextMenu, NoteMenu } from "@/modules/notes/ui/components/note-menu";
import { NoteOpen } from "@/modules/notes/ui/components/note-open";
import { cardBody, preview } from "@/modules/notes/ui/helpers/listing";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";

// The renderer's own chunk, the one the Read view loads; the plain preview shows until it has.
const NoteMarkdown = lazy(() =>
  import("@/modules/editor/ui/components/note-markdown").then((m) => ({ default: m.NoteMarkdown })),
);

/**
 * One note in the grid: its title (opens it), the start of its body rendered, among your own its
 * menu, and its details at the bottom. Cards in a row share its height (the grid stretches them).
 */
export function NoteCard({
  note: n,
  inPinned,
  current,
}: {
  note: Note;
  inPinned: boolean;
  current: boolean;
}) {
  const { editable } = useLayoutSettings();
  const body = cardBody(n);
  const content = (
    <>
      <div className="flex items-start gap-1">
        <CoverButton render={<NoteOpen note={n} />} aria-current={current}>
          <span className="line-clamp-2">{n.title}</span>
        </CoverButton>
        {editable && <NoteMenu note={n} className="relative z-10 -mt-1.5 -mr-1.5" />}
      </div>
      {body && (
        // A glimpse, not the note: nothing in it is focusable or clickable (a link, a box), so
        // a click anywhere opens the note.
        <div
          inert
          className="pointer-events-none mt-1 max-h-40 overflow-hidden text-caption text-muted-foreground mask-b-from-70% [&_h1]:text-sm [&_h2]:text-sm [&_h3]:text-sm"
        >
          <Suspense fallback={<p className="wrap-anywhere">{preview(n)}</p>}>
            <NoteMarkdown body={body} />
          </Suspense>
        </div>
      )}
      <CardMeta note={n} inPinned={inPinned} />
    </>
  );
  return editable ? (
    <NoteContextMenu
      note={n}
      render={<ClickableCard render={<li />} current={current} className="min-h-36 p-3" />}
    >
      {content}
    </NoteContextMenu>
  ) : (
    <ClickableCard render={<li />} current={current} className="min-h-36 p-3">
      {content}
    </ClickableCard>
  );
}
