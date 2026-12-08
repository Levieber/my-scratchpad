import { lazy, Suspense } from "react";

import { ListMessage } from "@/web/components/shell/list-message";
import { Badge } from "@/web/components/ui/badge";
import type { FullRevision } from "@/web/lib/api";

// The renderer is the Read view's own chunk: loaded with the first revision read, if ever.
const NoteMarkdown = lazy(() =>
  import("@/web/components/editor/note-markdown").then((m) => ({ default: m.NoteMarkdown })),
);

/**
 * A revision as it was, in History's Read: its own title, kind and tags (the toolbar shows
 * today's) over its text. A snapshot, so nothing in it acts: no ticking, no following a link out
 * of History, and an embedded view shown as written rather than run, which would put today's
 * notes in the past.
 */
export function HistoryVersion({ revision }: { revision: FullRevision }) {
  const reference = revision.kind === "reference";
  return (
    <article
      aria-label="This version"
      className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border bg-card px-3.5 py-2.5 text-base/[1.6] wrap-break-word"
    >
      <header className="mb-2.5 flex flex-col gap-1.5 border-b border-border pb-2.5">
        <h2 className="text-title font-bold">{revision.title || "Untitled"}</h2>
        {(reference || revision.tags.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {reference && (
              <Badge variant="outline" className="text-muted-foreground">
                Reference
              </Badge>
            )}
            {revision.tags.map((t) => (
              <Badge key={t} variant="secondary">
                #{t}
              </Badge>
            ))}
          </div>
        )}
      </header>
      {revision.body.trim() ? (
        <Suspense fallback={<ListMessage className="p-0">Loading…</ListMessage>}>
          <NoteMarkdown body={revision.body} />
        </Suspense>
      ) : (
        <p className="text-muted-foreground">This version had no text.</p>
      )}
    </article>
  );
}
