import { ArrowLeftIcon, RotateCcwIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { HistoryChanges } from "@/web/components/editor/history-changes";
import { HistoryDiff } from "@/web/components/editor/history-diff";
import { HistoryVersion } from "@/web/components/editor/history-version";
import { Trail, usePathCrumbs } from "@/web/components/editor/page-links";
import { IconButton } from "@/web/components/shell/icon-button";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import { Page, PageHeader } from "@/web/components/shell/page";
import { Row } from "@/web/components/shell/row";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/shell/tabs";
import {
  historyError,
  loadRevision,
  useDiff,
  useRevision,
  useRevisions,
} from "@/web/hooks/history.hook";
import type { FullRevision, Note } from "@/web/lib/api";
import { ago } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

const meta = "text-xs text-muted-foreground";

type Mode = "diff" | "changes" | "read";

const PANEL = "flex min-h-0 flex-col gap-2 rounded-md focus-ring";

/**
 * A note's revisions, and the chosen one: what it changed (Diff), the note with its changes marked
 * (Changes) or the note as it was (Read); a way back to any of them. A page of its own, on the
 * `wide` frame: the list beside the revision, which past 1440 px don't drift apart.
 */
export function History({
  note,
  onRestore,
  onBack,
}: {
  note: Note;
  onRestore: (revision: FullRevision) => void;
  onBack: () => void;
}) {
  const noteId = note.id;
  const { data: revisions, error: listError } = useRevisions(noteId);
  // The latest revision until the person chooses another.
  const [chosen, setChosen] = useState<number | null>(null);
  const selected = chosen ?? revisions?.[0]?.id ?? null;
  const entry = revisions?.find((r) => r.id === selected);
  // Diff first, as History always opened; a revision is asked for whole only once it is read,
  // and Changes reads the one before it too, from the same cache as Read.
  const [mode, setMode] = useState<Mode>("diff");
  const { data: diff, error: diffError } = useDiff(
    noteId,
    mode === "read" ? null : (entry ?? null),
  );
  const { data: version, error: versionError } = useRevision(
    noteId,
    mode === "diff" ? null : (entry ?? null),
  );
  // The one before it is next in the list (newest first), so it is asked for alongside the diff
  // rather than after it; past the list's end, the diff names it.
  const before = entry && revisions?.[revisions.indexOf(entry) + 1];
  const { data: previous, error: previousError } = useRevision(
    noteId,
    mode === "changes" ? (before ?? diff?.from ?? null) : null,
  );
  const [restoreError, setRestoreError] = useState<unknown>(null);

  const restore = async () => {
    if (!entry) return;
    try {
      onRestore(await loadRevision(noteId, entry));
    } catch (e) {
      setRestoreError(e);
    }
  };

  // The note's own pages, then the note, which leads back to it.
  const crumbs = [
    ...usePathCrumbs(note),
    { id: note.id, title: note.title || "Untitled", open: onBack },
  ];
  const restorable = !!entry && entry.id !== revisions?.[0]?.id;
  const page = (body: ReactNode) => (
    <Page
      width="wide"
      className="gap-3 max-wide:gap-3"
      header={
        <PageHeader
          title="History"
          leading={
            <IconButton label="Back to note" onClick={onBack}>
              <ArrowLeftIcon />
            </IconButton>
          }
          breadcrumbs={<Trail crumbs={crumbs} />}
          // The one thing done here, so a phone keeps it in sight rather than in a menu.
          actions={
            restorable
              ? [
                  {
                    value: "restore",
                    label: "Restore this version",
                    icon: <RotateCcwIcon />,
                    primary: true,
                  },
                ]
              : []
          }
          onAction={() => void restore()}
        />
      }
    >
      {body}
    </Page>
  );

  if (listError) return page(<p className={cn("flex-1", meta)}>{historyError(listError)}</p>);
  if (!revisions) return page(<p className={cn("flex-1", meta)}>Loading history…</p>);

  // Said where the revision would be, so another one, or the other mode, can still be chosen.
  const problem = (error: unknown) =>
    error ? <p className={meta}>{historyError(error)}</p> : null;

  return page(
    // Revisions on the left, the selected change on the right; stacked on a phone.
    <section
      className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,30%)_1fr] gap-3 wide:grid-cols-[minmax(180px,260px)_minmax(0,1fr)] wide:grid-rows-none wide:gap-5"
      aria-label="History"
    >
      <ol className="overflow-y-auto">
        {revisions.map((r, i) => (
          <li key={r.id}>
            <Row
              render={(props) => <button type="button" {...props} />}
              current={r.id === selected}
              className="block w-full px-2.5 py-2 text-left"
              aria-current={r.id === selected}
              onClick={() => {
                setChosen(r.id);
                setRestoreError(null);
              }}
            >
              <span className="block text-sm font-semibold">
                {ago(r.updated_at)}
                {i === 0 && (
                  <MetaBadge variant="outline" className="ml-1.5">
                    current
                  </MetaBadge>
                )}
              </span>
              <span className={meta}>
                {r.author} · <span className="text-success">+{r.added}</span>{" "}
                <span className="text-destructive">−{r.removed}</span>
              </span>
            </Row>
          </li>
        ))}
      </ol>
      {entry && (
        <Tabs<Mode>
          className="flex min-h-0 min-w-0 gap-2"
          value={mode}
          onValueChange={(v) => {
            setMode(v);
            setRestoreError(null);
          }}
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <span className={meta}>
              {new Date(entry.updated_at).toLocaleString()} by {entry.author}
              {diff && !diff.from && " · created"}
            </span>
            <TabsList aria-label="Show this version as">
              <TabsTrigger value="diff">Diff</TabsTrigger>
              <TabsTrigger value="changes">Changes</TabsTrigger>
              <TabsTrigger value="read">Read</TabsTrigger>
            </TabsList>
          </header>
          <TabsContent value="diff" className={PANEL}>
            {problem(diffError ?? restoreError) ?? (diff && <HistoryDiff diff={diff} />)}
          </TabsContent>
          <TabsContent value="changes" className={PANEL}>
            {problem(diffError ?? versionError ?? previousError ?? restoreError) ??
              (diff && version && (!diff.from || previous) ? (
                <HistoryChanges
                  revision={version}
                  previous={previous ?? null}
                  changes={diff.changes}
                />
              ) : (
                <p className={meta}>Loading this version…</p>
              ))}
          </TabsContent>
          <TabsContent value="read" className={PANEL}>
            {problem(versionError ?? restoreError) ??
              (version ? (
                <HistoryVersion revision={version} />
              ) : (
                <p className={meta}>Loading this version…</p>
              ))}
          </TabsContent>
        </Tabs>
      )}
    </section>,
  );
}
