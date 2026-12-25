import { ArrowUpIcon } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";

import { renderSharedComponent } from "@/modules/blocks/ui/components/note-components";
import { NoteFilesContext } from "@/modules/files/ui/helpers/note-files";
import { LeftOut } from "@/modules/sharing/ui/components/left-out";
import { SharedBar } from "@/modules/sharing/ui/components/shared-bar";
import { SharedFrame, SharedLoading, SHEET } from "@/modules/sharing/ui/components/shared-frame";
import { SharedMeta } from "@/modules/sharing/ui/components/shared-meta";
import { SharedOutline } from "@/modules/sharing/ui/components/shared-outline";
import { SharedProblem } from "@/modules/sharing/ui/components/shared-problem";
import {
  goToHeading,
  type Heading,
  headingHref,
  headingsShown,
  OUTLINE_FROM,
  scrollToHeading,
} from "@/modules/sharing/ui/helpers/shared-headings";
import {
  leavesOut,
  linkPaths,
  sharedFile,
  sharedFiles,
} from "@/modules/sharing/ui/helpers/shared-note";
import { needsRoom, needsTitle } from "@/modules/sharing/ui/helpers/shared-reading";
import { overflows, toTop, usePageScroll } from "@/modules/sharing/ui/hooks/page-scroll.hook";
import { useSharedNote } from "@/modules/sharing/ui/hooks/shares.hook";
import type { SharedNote } from "@/shared/domain/domain";
import { shareHeadingOf } from "@/shared/domain/pages";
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

const READING = { hrefOf: headingHref, goTo: goToHeading };

const goToAddressed = () => {
  const heading = shareHeadingOf(location);
  if (heading) scrollToHeading(heading);
};

/** Tells the note's headings once its text is on the page; mounted again for another text. */
function Outlined({ onShown }: { onShown: (headings: Heading[]) => void }) {
  useEffect(() => onShown(headingsShown()), [onShown]);
  return null;
}

/** Goes to the heading the link names, once there is one, and to any the address names later. */
function Addressed() {
  useEffect(() => {
    goToAddressed();
    addEventListener("hashchange", goToAddressed);
    return () => removeEventListener("hashchange", goToAddressed);
  }, []);
  return null;
}

function Sheet({
  note,
  token,
  room,
  onShown,
}: {
  note: SharedNote;
  token: string;
  room: boolean;
  onShown: (headings: Heading[]) => void;
}) {
  const paths = useMemo(() => linkPaths(note), [note]);
  // The same while the note is read again: another would read every image again.
  const read = useCallback((id: string) => sharedFile(token, id), [token]);
  const files = useMemo(() => sharedFiles(note, read), [note, read]);
  const renderComponent = useMemo(() => renderSharedComponent(note), [note]);
  return (
    <article data-slot="pad-shared-sheet" className={SHEET}>
      <SharedMeta note={note} />
      {needsTitle(note) && <h1 className="mb-2 text-2xl font-bold wrap-anywhere">{note.title}</h1>}
      <div data-slot="pad-shared-body" className={cn("min-w-0 text-base/relaxed", room && MEASURE)}>
        <Suspense fallback={<Loading shape="lines" code />}>
          <NoteFilesContext.Provider value={files}>
            <NoteMarkdown
              body={note.body}
              linkTo={(target) => paths.get(target) ?? null}
              renderComponent={renderComponent}
              reading={READING}
            />
          </NoteFilesContext.Provider>
          <Outlined key={note.body} onShown={onShown} />
          <Addressed />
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
  const [headings, setHeadings] = useState<Heading[]>([]);
  const outline = note && headings.length >= OUTLINE_FROM ? headings : [];
  const room = useMemo(() => note !== undefined && needsRoom(note), [note]);
  useTitle(note ? note.title || t.visitor.sharedNote : undefined, { bare: true });

  return (
    <TooltipProvider delay={400}>
      <SharedFrame
        room={room}
        bar={
          <SharedBar
            title={note?.title}
            headings={outline}
            actions={note !== undefined || !problem}
          />
        }
        aside={outline.length > 0 && <SharedOutline headings={outline} />}
        footer={<BackToTop />}
      >
        {note ? (
          <Sheet note={note} token={token} room={room} onShown={setHeadings} />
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
