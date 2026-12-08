import { useState } from "react";

import { HistoryChanges } from "@/web/components/editor/history-changes";
import { HistoryDiff } from "@/web/components/editor/history-diff";
import { HistoryVersion } from "@/web/components/editor/history-version";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import { Row } from "@/web/components/shell/row";
import { Button } from "@/web/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/ui/tabs";
import {
  historyError,
  loadRevision,
  useDiff,
  useRevision,
  useRevisions,
} from "@/web/hooks/history.hook";
import type { FullRevision } from "@/web/lib/api";
import { ago } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

const meta = "text-xs text-muted-foreground";

type Mode = "diff" | "changes" | "read";

const PANEL = "flex min-h-0 flex-col gap-2 rounded-md focus-ring";

/**
 * A note's revisions, and the chosen one: what it changed (Diff), the note with its changes marked
 * (Changes) or the note as it was (Read); a way back to any of them.
 */
export function History({
  noteId,
  onRestore,
}: {
  noteId: string;
  onRestore: (revision: FullRevision) => void;
}) {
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

  if (listError) return <p className={cn("flex-1", meta)}>{historyError(listError)}</p>;
  if (!revisions) return <p className={cn("flex-1", meta)}>Loading history…</p>;

  // Said where the revision would be, so another one, or the other mode, can still be chosen.
  const problem = (error: unknown) =>
    error ? <p className={meta}>{historyError(error)}</p> : null;

  return (
    // Revisions on the left, the selected change on the right; stacked where the editor is narrow
    // (a phone, or a wide screen with the list beside it), as wide as the editor's own column.
    <section
      className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,30%)_1fr] gap-3 @xl/editor:grid-cols-[minmax(160px,220px)_minmax(0,1fr)] @xl/editor:grid-rows-none"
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
        // Base UI marks the orientation as data-orientation, not the data-horizontal shadcn's
        // Tabs reads to stack the list over the panel.
        <Tabs
          className="flex min-h-0 min-w-0 flex-col gap-2"
          value={mode}
          onValueChange={(v: Mode) => {
            setMode(v);
            setRestoreError(null);
          }}
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <span className={meta}>
              {new Date(entry.updated_at).toLocaleString()} by {entry.author}
              {diff && !diff.from && " · created"}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <TabsList aria-label="Show this version as">
                <TabsTrigger value="diff">Diff</TabsTrigger>
                <TabsTrigger value="changes">Changes</TabsTrigger>
                <TabsTrigger value="read">Read</TabsTrigger>
              </TabsList>
              {entry.id !== revisions[0]?.id && (
                <Button variant="outline" size="sm" onClick={() => void restore()}>
                  Restore this version
                </Button>
              )}
            </div>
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
    </section>
  );
}
