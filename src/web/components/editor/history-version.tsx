import { lazy, type ReactNode, Suspense } from "react";

import { ListMessage } from "@/web/components/shell/list-message";
import { Badge } from "@/web/components/ui/badge";
import type { FullRevision, NoteDiff } from "@/web/lib/api";

// The renderer is the Read view's own chunk: loaded with the first revision read, if ever.
const NoteMarkdown = lazy(() =>
  import("@/web/components/editor/note-markdown").then((m) => ({ default: m.NoteMarkdown })),
);

/**
 * A revision's text, rendered as a snapshot: nothing in it acts. No ticking, no following a link
 * out of History, and an embedded view shown as written rather than run, which would put today's
 * notes in the past.
 */
export function SnapshotMarkdown({ body }: { body: string }) {
  return (
    <Suspense fallback={<ListMessage className="p-0">Loading…</ListMessage>}>
      <NoteMarkdown body={body} />
    </Suspense>
  );
}

const REMOVED = "bg-destructive/14 text-destructive line-through decoration-destructive";
const ADDED = "bg-success/14 text-success no-underline";

const asTags = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/**
 * A revision's own title, kind and tags (the toolbar shows today's), with what it changed of them
 * marked: the old title struck before the new one, removed tags struck, added ones green.
 */
function RevisionHeader({
  revision,
  changes = {},
}: {
  revision: FullRevision;
  changes?: NoteDiff["changes"] | undefined;
}) {
  const title = revision.title || "Untitled";
  const reference = revision.kind === "reference";
  const wasReference = changes.kind?.from === "reference";
  const before = changes.tags ? asTags(changes.tags.from) : revision.tags;
  const removed = before.filter((t) => !revision.tags.includes(t));
  return (
    <header className="mb-2.5 flex flex-col gap-1.5 border-b border-border pb-2.5">
      <h2 className="text-title font-bold">
        {changes.title ? (
          <>
            {/* The first revision had no title before it, not an empty one. */}
            {changes.title.from !== null && (
              <del className="mr-2 font-normal text-muted-foreground decoration-destructive">
                {(typeof changes.title.from === "string" && changes.title.from) || "Untitled"}
              </del>
            )}
            <ins className="rounded-sm text-success no-underline">{title}</ins>
          </>
        ) : (
          title
        )}
      </h2>
      {(reference || wasReference || revision.tags.length > 0 || removed.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {reference &&
            (changes.kind ? (
              <Badge variant="outline" render={<ins />} className={ADDED}>
                Reference
              </Badge>
            ) : (
              <Badge variant="outline" className="text-muted-foreground">
                Reference
              </Badge>
            ))}
          {wasReference && (
            <Badge variant="outline" render={<del />} className={REMOVED}>
              Reference
            </Badge>
          )}
          {revision.tags.map((t) =>
            before.includes(t) ? (
              <Badge key={t} variant="secondary">
                #{t}
              </Badge>
            ) : (
              <Badge key={t} variant="secondary" render={<ins />} className={ADDED}>
                #{t}
              </Badge>
            ),
          )}
          {removed.map((t) => (
            <Badge key={t} variant="secondary" render={<del />} className={REMOVED}>
              #{t}
            </Badge>
          ))}
        </div>
      )}
    </header>
  );
}

/** A revision in History, under its own header: as it was (Read) or what it changed (Changes). */
export function RevisionArticle({
  label,
  revision,
  changes,
  children,
}: {
  label: string;
  revision: FullRevision;
  changes?: NoteDiff["changes"];
  children: ReactNode;
}) {
  return (
    <article
      aria-label={label}
      className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border bg-card px-3.5 py-2.5 text-base/[1.6] wrap-break-word"
    >
      <RevisionHeader revision={revision} changes={changes} />
      {children}
    </article>
  );
}

/** A revision as it was, in History's Read. */
export function HistoryVersion({ revision }: { revision: FullRevision }) {
  return (
    <RevisionArticle label="This version" revision={revision}>
      {revision.body.trim() ? (
        <SnapshotMarkdown body={revision.body} />
      ) : (
        <p className="text-muted-foreground">This version had no text.</p>
      )}
    </RevisionArticle>
  );
}
