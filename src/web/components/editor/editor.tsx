import { lazy, Suspense } from "react";

import { EditorToolbar } from "@/web/components/editor/editor-toolbar";
import { NoteEditor } from "@/web/components/editor/note-editor";
import { LinkedFrom, Subpages } from "@/web/components/editor/page-links";
import { RenameLinksBanner } from "@/web/components/editor/rename-links-banner";
import { GUTTER, WIDTH } from "@/web/components/shell/page";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/shell/tabs";
import { Input } from "@/web/components/shell/text-input";
import { useEditor, useLiveOpenNote } from "@/web/hooks/editor.hook";
import { saveLabel } from "@/web/lib/draft";
import type { EditorMode } from "@/web/lib/editor-session";
import { ago } from "@/web/lib/listing";
import { session } from "@/web/lib/session";
import { cn } from "@/web/lib/utils";

// Most visits never open a note's history: a chunk of its own, loaded when opened, wherever the
// bundler splits (Bun.build with `splitting`). Bun.serve's HTML import doesn't split yet, so the
// server still sends it in the one chunk (docs/architecture.md, "State in the PWA").
const History = lazy(() =>
  import("@/web/components/editor/history").then((m) => ({ default: m.History })),
);

const setBody = (body: string) => session.edit({ body });

/**
 * The open note, or its history: a page of its own on the whole canvas, its revisions beside the
 * one shown (history.tsx).
 */
export function Editor() {
  const { current, showHistory } = useEditor();
  useLiveOpenNote();
  if (showHistory && current)
    return (
      <Suspense
        fallback={<p className="flex-1 p-5 text-xs text-muted-foreground">Loading history…</p>}
      >
        <History
          key={current.id}
          note={current}
          onRestore={session.restore}
          onBack={() => void session.toggleHistory()}
        />
      </Suspense>
    );
  return <NoteForm />;
}

/**
 * The open note's form in the `reading` column, centred on the canvas beside the rail, as its
 * shared page reads: its header, then one sheet holding its tags, Read | Write and its text.
 */
function NoteForm() {
  const { draft, current, saveState, saveError, mode, external } = useEditor();
  return (
    <main
      data-slot="pad-note"
      className={cn(
        "flex min-h-0 min-w-0 flex-1 content-column flex-col gap-2.5 py-3.5 max-wide:py-3",
        GUTTER,
        WIDTH.reading,
      )}
    >
      <EditorToolbar />
      <RenameLinksBanner />
      <div
        data-slot="pad-note-sheet"
        className="flex min-h-0 flex-1 flex-col rounded-lg border border-border bg-card"
      >
        <Tabs<EditorMode>
          className="min-h-0 flex-1 gap-0"
          value={mode}
          onValueChange={(v) => session.setMode(v)}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border px-3 py-2 max-wide:px-2">
            <Input
              className="flex-[1_1_12rem]"
              aria-label="Tags"
              placeholder="tags, comma separated"
              value={draft.tags}
              onValueChange={(tags) => session.edit({ tags })}
            />
            <TabsList>
              <TabsTrigger value="read">Read</TabsTrigger>
              <TabsTrigger value="write">Write</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent
            value={mode}
            className="flex min-h-0 flex-col gap-1.5 rounded-b-lg p-2 focus-ring max-wide:p-1.5"
          >
            <NoteEditor
              mode={mode}
              value={draft.body}
              onChange={setBody}
              external={external}
              noteId={current?.id}
            />
          </TabsContent>
        </Tabs>
      </div>
      {/* A note the server hasn't seen yet has nothing under it, and nowhere to file under. */}
      {current && (
        // A page with dozens of subpages or backlinks would otherwise take the editor's height,
        // down to nothing on a phone: past a share of the screen, they scroll. The padding keeps
        // a focused link's ring from being clipped at the scroll area's edge.
        <div
          data-slot="pad-note-links"
          className="-m-1 flex max-h-[30dvh] flex-none flex-col gap-2.5 overflow-y-auto p-1"
        >
          <Subpages note={current} />
          <LinkedFrom note={current} />
        </div>
      )}
      <footer className="flex justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {current
            ? `by ${current.author} · created ${ago(current.created_at)} · updated ${ago(current.updated_at)}`
            : "new note"}
        </span>
        {/* Announced, since it can say an edit is only on this device or conflicted. */}
        <output>{saveLabel(saveState, saveError)}</output>
      </footer>
    </main>
  );
}
