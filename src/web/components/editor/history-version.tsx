import { lazy, type ReactElement, type ReactNode, Suspense } from "react";

import { Badge } from "@/web/components/shell/badge";
import { ListMessage } from "@/web/components/shell/list-message";
import type { FullRevision, NoteDiff } from "@/web/lib/api";
import type { Mark } from "@/web/lib/changes";
import { cn } from "@/web/lib/utils";

// The renderer is the Read view's own chunk: loaded with the first revision read, if ever. Given
// only a body: a revision is a snapshot, so nothing in it acts. No ticking, no following a link out
// of History, and an embedded view shown as written rather than run, which would put today's notes
// in the past.
export const SnapshotMarkdown = lazy(() =>
  import("@/web/components/editor/note-markdown").then((m) => ({
    default: ({ body }: { body: string }) => <m.NoteMarkdown body={body} />,
  })),
);

/** Where snapshots render, saying so while the renderer loads. */
export function SnapshotSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ListMessage className="p-0">Loading…</ListMessage>}>{children}</Suspense>
  );
}

/** How each mark looks, in the header and the text alike. */
export const MARK_TINT: Record<Mark, string> = {
  kept: "",
  removed: "bg-destructive/14 line-through decoration-destructive",
  added: "bg-success/14 no-underline",
};

const MARKED_BADGE: Record<Mark, { render?: ReactElement; className: string }> = {
  kept: { className: "" },
  removed: { render: <del />, className: cn(MARK_TINT.removed, "text-destructive") },
  added: { render: <ins />, className: cn(MARK_TINT.added, "text-success") },
};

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
  const before = changes.tags ? (changes.tags.from ?? []) : revision.tags;
  const kinds: [string, Mark][] = [
    ...(revision.kind === "reference"
      ? [["Reference", changes.kind ? "added" : "kept"] as [string, Mark]]
      : []),
    ...(changes.kind?.from === "reference" ? [["Reference", "removed"] as [string, Mark]] : []),
  ];
  const tags: [string, Mark][] = [
    ...revision.tags.map((t): [string, Mark] => [t, before.includes(t) ? "kept" : "added"]),
    ...before.filter((t) => !revision.tags.includes(t)).map((t): [string, Mark] => [t, "removed"]),
  ];
  return (
    <header className="mb-2.5 flex flex-col gap-1.5 border-b border-border pb-2.5">
      <h2 className="text-title font-bold">
        {changes.title ? (
          <>
            {/* The first revision had no title before it, not an empty one. */}
            {changes.title.from !== null && (
              <del className="mr-2 font-normal text-muted-foreground decoration-destructive">
                {changes.title.from || "Untitled"}
              </del>
            )}
            <ins className="rounded-sm text-success no-underline">{title}</ins>
          </>
        ) : (
          title
        )}
      </h2>
      {kinds.length + tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {kinds.map(([label, mark]) => (
            <Badge
              key={mark}
              variant="outline"
              {...MARKED_BADGE[mark]}
              className={cn(
                mark === "kept" && "text-muted-foreground",
                MARKED_BADGE[mark].className,
              )}
            >
              {label}
            </Badge>
          ))}
          {tags.map(([t, mark]) => (
            <Badge key={t} variant="secondary" {...MARKED_BADGE[mark]}>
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
        <SnapshotSuspense>
          <SnapshotMarkdown body={revision.body} />
        </SnapshotSuspense>
      ) : (
        <p className="text-muted-foreground">This version had no text.</p>
      )}
    </RevisionArticle>
  );
}
