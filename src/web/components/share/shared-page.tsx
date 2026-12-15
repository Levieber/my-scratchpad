import { lazy, Suspense, useEffect, useMemo } from "react";

import { renderSharedComponent } from "@/web/components/notes/note-components";
import { ListMessage } from "@/web/components/shell/list-message";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import { GUTTER, WIDTH } from "@/web/components/shell/page";
import { useSharedNote } from "@/web/hooks/shares.hook";
import { locale, t } from "@/web/lib/lang";
import { ago } from "@/web/lib/listing";
import { leavesOut, linkPaths } from "@/web/lib/shared-note";
import { cn } from "@/web/lib/utils";

import { LeftOut } from "./left-out";

// The renderer is a chunk of its own, as in the app's Read view (note-markdown.tsx).
const NoteMarkdown = lazy(() =>
  import("@/web/components/editor/note-markdown").then((m) => ({ default: m.NoteMarkdown })),
);

/**
 * A shared note, for whoever holds its link: a standalone Warm Notebook reading sheet in the
 * centred reading column (960 px) with no workspace rail or app chrome (web/main.tsx). A link to
 * another note, and an embedded view's notes, lead to their own pages when those are shared too;
 * what isn't is said once, under it.
 */
export function SharedPage({ token }: { token: string }) {
  const { note, problem } = useSharedNote(token);
  const paths = useMemo(() => (note ? linkPaths(note) : new Map<string, string>()), [note]);
  const renderComponent = useMemo(() => (note ? renderSharedComponent(note) : undefined), [note]);
  useEffect(() => {
    if (note) document.title = note.title || t.visitor.sharedNote;
  }, [note]);

  return (
    // The note's own column (`reading`), centred without a workspace rail.
    <main
      data-slot="pad-shared"
      className={cn(
        "flex h-dvh scroll-column flex-col gap-4 py-6 max-wide:gap-3 max-wide:py-4",
        GUTTER,
        WIDTH.reading,
      )}
    >
      {note ? (
        <>
          <header className="flex flex-wrap items-center justify-between gap-2">
            <MetaBadge variant="muted">{t.visitor.sharedNote}</MetaBadge>
            <span className="text-xs text-muted-foreground">
              {t.visitor.updated(ago(note.updated_at))}
            </span>
          </header>
          <article
            data-slot="pad-shared-sheet"
            className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card p-6 max-wide:p-4"
          >
            <div className="min-w-0 text-base/relaxed">
              <Suspense fallback={<ListMessage className="p-0">{t.common.loading}</ListMessage>}>
                <NoteMarkdown
                  body={note.body}
                  linkTo={(target) => paths.get(target) ?? null}
                  renderComponent={renderComponent}
                />
              </Suspense>
            </div>
            {leavesOut(note) && <LeftOut />}
          </article>
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
            <span>{t.visitor.from}</span>
            <span>{t.visitor.updated(new Date(note.updated_at).toLocaleDateString(locale))}</span>
          </footer>
        </>
      ) : problem ? (
        <section
          data-slot="pad-shared-sheet"
          className="my-auto flex flex-col gap-2 rounded-lg border border-border bg-card p-6 text-center max-wide:p-4"
        >
          <h1 className="text-title font-bold">
            {problem === "gone" ? t.visitor.goneTitle : t.visitor.failedTitle}
          </h1>
          <p className="text-sm text-muted-foreground">
            {problem === "gone"
              ? t.visitor.gone
              : problem === "offline"
                ? t.visitor.offline
                : t.visitor.failed}
          </p>
        </section>
      ) : (
        <ListMessage className="my-auto text-center">{t.common.loading}</ListMessage>
      )}
    </main>
  );
}
