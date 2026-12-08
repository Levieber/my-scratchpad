import { useState } from "react";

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
import type { FullRevision, NoteDiff } from "@/web/lib/api";
import { ago } from "@/web/lib/listing";
import { cn } from "@/web/lib/utils";

// The unified diff's own header names the revisions, which the panel already shows.
const diffRows = (diff: string) =>
  diff
    .split("\n")
    .filter((line, i) => line && !(i < 2 && /^(---|\+\+\+) /.test(line)))
    .map((line) => ({
      line,
      kind: line.startsWith("@@")
        ? ("hunk" as const)
        : line[0] === "+"
          ? ("add" as const)
          : line[0] === "-"
            ? ("del" as const)
            : ("ctx" as const),
    }));

const ROW = {
  hunk: "mt-1.5 text-muted-foreground",
  add: "bg-success/14",
  del: "bg-destructive/14",
  ctx: "",
};

const meta = "text-xs text-muted-foreground";

// A changed title, kind or tag list as text.
const show = (v: unknown): string => {
  if (Array.isArray(v)) return v.map((t) => `#${String(t)}`).join(" ") || "none";
  return typeof v === "string" ? v : "none";
};

type Mode = "diff" | "read";

const PANEL = "flex min-h-0 flex-col gap-2 rounded-md focus-ring";

/**
 * A note's revisions, and the chosen one: what it changed (Diff) or the note as it was (Read); a
 * way back to any of them.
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
  // Diff first, as History always opened; a revision is asked for whole only once it is read.
  const [mode, setMode] = useState<Mode>("diff");
  const { data: diff, error: diffError } = useDiff(
    noteId,
    mode === "diff" ? (entry ?? null) : null,
  );
  const { data: version, error: versionError } = useRevision(
    noteId,
    mode === "read" ? (entry ?? null) : null,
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
              <TabsList>
                <TabsTrigger value="diff">Diff</TabsTrigger>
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
            {problem(diffError ?? restoreError) ?? (diff && <Changes diff={diff} />)}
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

/** What a revision changed: its title, kind or tags, then its text line by line. */
function Changes({ diff }: { diff: NoteDiff }) {
  return (
    <>
      {Object.entries(diff.changes).map(([field, c]) => (
        <p key={field} className={meta}>
          {field}: <del>{show(c.from)}</del> →{" "}
          <ins className="text-success no-underline">{show(c.to)}</ins>
        </p>
      ))}
      {diff.diff ? (
        <figure
          className="m-0 flex-1 overflow-auto rounded-lg border border-border bg-card py-2 font-mono text-caption"
          aria-label="Changes to the text"
        >
          {diffRows(diff.diff).map((row, i) => (
            <div key={i} className={cn("px-3 whitespace-pre-wrap wrap-anywhere", ROW[row.kind])}>
              {row.line}
            </div>
          ))}
        </figure>
      ) : (
        <p className={meta}>The text didn't change.</p>
      )}
    </>
  );
}
