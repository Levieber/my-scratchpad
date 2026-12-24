import { ArrowUpIcon } from "lucide-react";
import { lazy, Suspense, useMemo } from "react";

import { renderSharedComponent } from "@/modules/blocks/ui/components/note-components";
import { LeftOut } from "@/modules/sharing/ui/components/left-out";
import { SharedBar } from "@/modules/sharing/ui/components/shared-bar";
import { SharedFrame, SharedLoading, SHEET } from "@/modules/sharing/ui/components/shared-frame";
import { SharedMeta } from "@/modules/sharing/ui/components/shared-meta";
import { SharedProblem } from "@/modules/sharing/ui/components/shared-problem";
import { leavesOut, linkPaths } from "@/modules/sharing/ui/helpers/shared-note";
import { needsRoom, startsWithHeading } from "@/modules/sharing/ui/helpers/shared-reading";
import { overflows, toTop, usePageScroll } from "@/modules/sharing/ui/hooks/page-scroll.hook";
import { useSharedNote } from "@/modules/sharing/ui/hooks/shares.hook";
import type { SharedNote } from "@/shared/domain/domain";
import { QuietButton } from "@/shared/ui/components/content/quiet";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Toaster } from "@/shared/ui/components/messages/toaster";
import { TooltipProvider } from "@/shared/ui/components/overlays/hint";
import { t } from "@/shared/ui/helpers/lang";
import { theme } from "@/shared/ui/helpers/theme";
import { cn } from "@/shared/ui/helpers/utils";
import { useStore } from "@/shared/ui/hooks/store.hook";
import { useTitle } from "@/shared/ui/hooks/title.hook";

// The renderer is a chunk of its own, as in the app's Read view (note-markdown.tsx).
const NoteMarkdown = lazy(() =>
  import("@/modules/editor/ui/components/note-markdown").then((m) => ({ default: m.NoteMarkdown })),
);

/** In the wide sheet, lines of prose stop where they are still easy to follow; the rest fills it. */
const MEASURE = "[&>:is(p,ul,ol,blockquote,h1,h2,h3,h4,h5,h6)]:max-w-[68ch]";

function Sheet({ note, room }: { note: SharedNote; room: boolean }) {
  const paths = useMemo(() => linkPaths(note), [note]);
  const renderComponent = useMemo(() => renderSharedComponent(note), [note]);
  return (
    <article data-slot="pad-shared-sheet" className={SHEET}>
      <SharedMeta note={note} />
      {note.title && !startsWithHeading(note.body) && (
        <h1 className="mb-2 text-2xl font-bold wrap-anywhere">{note.title}</h1>
      )}
      <div className={cn("min-w-0 text-base/relaxed", room && MEASURE)}>
        <Suspense fallback={<Loading shape="lines" code />}>
          <NoteMarkdown
            body={note.body}
            linkTo={(target) => paths.get(target) ?? null}
            renderComponent={renderComponent}
          />
        </Suspense>
      </div>
      {leavesOut(note) && <LeftOut />}
    </article>
  );
}

function BackToTop() {
  if (!usePageScroll(overflows)) return null;
  return (
    <QuietButton className="print:hidden" onClick={toTop}>
      <ArrowUpIcon />
      {t.visitor.backToTop}
    </QuietButton>
  );
}

/**
 * A shared note, for whoever holds its link: a standalone Warm Notebook reading sheet with no
 * workspace rail or app chrome (app/ui/main.tsx), so it brings the providers and toasts it needs.
 * A link to another note, and an embedded view's notes, lead to their own pages when those are
 * shared too; what isn't is said once, under it.
 */
export function SharedPage({ token }: { token: string }) {
  const { note, problem, retry, retrying } = useSharedNote(token);
  const chosen = useStore(theme);
  const room = useMemo(() => note !== undefined && needsRoom(note), [note]);
  useTitle(note ? note.title || t.visitor.sharedNote : undefined, { bare: true });

  return (
    <TooltipProvider delay={400}>
      <SharedFrame
        room={room}
        bar={<SharedBar title={note?.title} actions={note !== undefined || !problem} />}
        footer={<BackToTop />}
      >
        {note ? (
          <Sheet note={note} room={room} />
        ) : problem ? (
          <SharedProblem problem={problem} retry={retry} retrying={retrying} />
        ) : (
          <SharedLoading />
        )}
      </SharedFrame>
      <div className="print:hidden">
        <Toaster
          theme={chosen}
          position="bottom-center"
          mobileOffset={{
            bottom: "max(16px, env(safe-area-inset-bottom))",
            left: "max(16px, env(safe-area-inset-left))",
            right: "max(16px, env(safe-area-inset-right))",
          }}
        />
      </div>
    </TooltipProvider>
  );
}
