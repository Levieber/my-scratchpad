import { TagIcon } from "lucide-react";
import { lazy, Suspense } from "react";

import { ConflictBanner } from "@/modules/editor/ui/components/conflict-banner";
import { EditorToolbar } from "@/modules/editor/ui/components/editor-toolbar";
import { LinkedFrom, Subpages } from "@/modules/editor/ui/components/linked-notes";
import { NoteEditor } from "@/modules/editor/ui/components/note-editor";
import { NoteProperties } from "@/modules/editor/ui/components/note-properties";
import { NoteSchedule } from "@/modules/editor/ui/components/note-schedule";
import { RenameLinksBanner } from "@/modules/editor/ui/components/rename-links-banner";
import { SaveStatus } from "@/modules/editor/ui/components/save-status";
import { saveLabel } from "@/modules/editor/ui/helpers/draft";
import type { EditorMode } from "@/modules/editor/ui/helpers/editor-session";
import { session } from "@/modules/editor/ui/helpers/session";
import { useConflictResolution } from "@/modules/editor/ui/hooks/conflict.hook";
import { useEditor, useLiveOpenNote } from "@/modules/editor/ui/hooks/editor.hook";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { useUnreadCause } from "@/modules/offline/ui/hooks/unread-cause.hook";
import { editPlainTags, plainTagsText } from "@/modules/properties/ui/helpers/note-properties";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/components/controls/tabs";
import { Input } from "@/shared/ui/components/controls/text-input";
import { GUTTER, WIDTH } from "@/shared/ui/components/frame/page";
import { FailedNotice } from "@/shared/ui/components/messages/failed-notice";
import { Loading } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

// Most visits never open a note's history: a chunk of its own, loaded when opened, wherever the
// bundler splits (Bun.build with `splitting`). Bun.serve's HTML import doesn't split yet, so the
// server still sends it in the one chunk (docs/architecture.md, "State in the PWA").
const History = lazy(() =>
  import("@/modules/editor/ui/components/history").then((m) => ({ default: m.History })),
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
        fallback={
          <Loading shape="lines" label={t.editor.loadingHistory} code className="flex-1 p-5" />
        }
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
 * The open note on the canvas beside the rail: its header, one sheet holding its tags,
 * Read | Write and its text, then subpages/backlinks and a full-width status footer.
 */
function NoteForm() {
  const { draft, current, saveState, saveError, mode, external, titleConflict } = useEditor();
  const conflicts = useConflictResolution(draft.body, current?.id);
  const failed = useUnreadCause() === "failed";
  const showConflictFooter =
    conflicts.count > 0 && saveState !== "saving" && saveState !== "error" && saveState !== "local";
  return (
    <main
      data-slot="pad-note"
      className={cn("flex h-full min-h-0 min-w-0 flex-1 flex-col", GUTTER, WIDTH.wide)}
    >
      <EditorToolbar />
      <div className="flex min-h-0 flex-1 content-column flex-col gap-2.5 pt-1 pb-3 max-wide:pb-2.5">
        <ConflictBanner
          count={conflicts.count}
          activeIndex={conflicts.activeIndex}
          onJump={conflicts.jump}
          titleConflict={titleConflict}
          onUseOtherTitle={session.applyOtherTitle}
          onDismissTitle={session.dismissTitleConflict}
        />
        <RenameLinksBanner />
        {/* The note is the whole screen, with no Page: it tells a read that failed behind it. */}
        {failed && <FailedNotice />}
        <div
          data-slot="pad-note-sheet"
          className="flex min-h-0 flex-1 flex-col rounded-lg border border-border bg-card"
        >
          <Tabs<EditorMode>
            className="min-h-0 flex-1 gap-0"
            value={mode}
            onValueChange={(v) => session.setMode(v)}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-5 py-1.5 max-wide:px-3">
              <div className="flex min-w-0 flex-[1_1_8rem] items-center gap-1.5 max-wide:flex-[1_1_100%]">
                <TagIcon aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />
                <Input
                  className="h-8 min-w-0 flex-1 border-transparent bg-transparent px-1 text-muted-foreground shadow-none dark:bg-transparent"
                  aria-label={t.common.tags}
                  placeholder={t.editor.tagsPlaceholder}
                  value={plainTagsText(draft.tags)}
                  onValueChange={(typed) =>
                    session.edit({ tags: editPlainTags(draft.tags, typed) })
                  }
                />
              </div>
              <div className="max-wide:me-auto">
                <NoteProperties />
              </div>
              <TabsList>
                <TabsTrigger value="read">{t.editor.read}</TabsTrigger>
                <TabsTrigger value="write">{t.editor.write}</TabsTrigger>
              </TabsList>
            </div>
            {current && <NoteSchedule key={current.id} id={current.id} tags={current.tags} />}
            <TabsContent value={mode} className="flex min-h-0 flex-col rounded-b-lg focus-ring">
              <NoteEditor
                mode={mode}
                value={draft.body}
                onChange={setBody}
                external={external}
                noteId={current?.id}
                activeConflict={conflicts.activeIndex}
                rawConflicts={conflicts.rawIndices}
                onToggleRawConflict={conflicts.setRaw}
                onResolveConflict={conflicts.resolve}
                onChangeConflictRaw={conflicts.changeRaw}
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
            className="relative -m-1 flex max-h-[30dvh] flex-none flex-col gap-1.5 overflow-y-auto border-t border-border p-1 pt-2.5"
          >
            <Subpages key={`subpages ${current.id}`} note={current} />
            <LinkedFrom key={`linked ${current.id}`} note={current} />
          </div>
        )}
      </div>
      <footer className="flex flex-none items-center justify-between gap-2 border-t border-border px-(--gutter) py-2 text-xs text-muted-foreground">
        {/* Truncated on one line so save status changes never wrap the footer and shift the editor. */}
        <span className="min-w-0 flex-1 truncate">
          {current
            ? t.history.byline(current.author, ago(current.created_at), ago(current.updated_at))
            : t.editor.newNote}
        </span>
        {/* Announced, since it can say an edit is only on this device or conflicted. */}
        <SaveStatus
          state={showConflictFooter ? "conflict" : saveState}
          label={
            showConflictFooter
              ? t.editor.status.conflicts(conflicts.count)
              : saveLabel(saveState, saveError)
          }
        />
      </footer>
    </main>
  );
}
