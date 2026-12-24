import { ArrowLeftIcon, RotateCcwIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import type { FullRevision, Note, Revision } from "@/app/ui/helpers/api";
import { originWords } from "@/modules/access/domain/author";
import { HistoryChanges } from "@/modules/editor/ui/components/history-changes";
import { HistoryDiff } from "@/modules/editor/ui/components/history-diff";
import { HistoryVersion } from "@/modules/editor/ui/components/history-version";
import { Trail, usePathCrumbs } from "@/modules/editor/ui/components/page-links";
import { Via } from "@/modules/notes/ui/components/origin";
import { ago, dateTime } from "@/modules/notes/ui/helpers/listing";
import {
  historyError,
  useRestore,
  useDiff,
  useRevision,
  useRevisions,
} from "@/modules/notes/ui/hooks/history.hook";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/components/controls/tabs";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import { useWorkspace } from "@/shared/ui/components/frame/workspace-rail";
import { Loading } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { wholeId } from "@/shared/ui/helpers/whole-id";

const meta = "text-xs text-muted-foreground";

/** `claude via mcp · claude-code`; the author alone when nothing says where from. */
const writtenBy = (r: Revision) =>
  [r.author, originWords(r) && t.query.via(originWords(r))].filter(Boolean).join(" ");

type Mode = "diff" | "changes" | "read";

const PANEL =
  "relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-b-lg p-5 focus-ring max-wide:p-3.5";

/**
 * A note's revisions, and the chosen one: what it changed (Diff), the note with its changes marked
 * (Changes) or the note as it was (Read); a way back to any of them. A page of its own across the
 * canvas beside the rail: revisions on the left, one sheet on the right (stacked where it is narrow).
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
  const { restore, restoring, error: restoreError, clear } = useRestore(noteId, entry, onRestore);

  const { railBeside } = useWorkspace();
  // The note's own pages, then the note, which leads back to it.
  const crumbs = [
    ...usePathCrumbs(note),
    { id: note.id, title: note.title || t.common.untitled, open: onBack },
  ];
  const restorable = !!entry && entry.id !== revisions?.[0]?.id;
  const page = (body: ReactNode) => (
    <Page
      width="wide"
      className="@container gap-3 max-wide:gap-3"
      header={
        <PageHeader
          title={t.editor.history}
          leading={
            <IconButton label={t.history.backToNote} onClick={onBack}>
              <ArrowLeftIcon />
            </IconButton>
          }
          breadcrumbs={<Trail crumbs={crumbs} />}
          // Outline while the rail already holds New (one primary action per screen); primary on a
          // phone or collapsed rail so it stays visible in the header rather than in a menu.
          actions={
            restorable
              ? [
                  {
                    value: "restore",
                    label: t.history.restoreThis,
                    short: t.common.restore,
                    icon: <RotateCcwIcon />,
                    primary: !railBeside,
                    pending: restoring,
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

  if (listError)
    return page(<p className={cn("flex-1", meta)}>{wholeId(historyError(listError))}</p>);
  if (!revisions)
    return page(<Loading shape="lines" label={t.editor.loadingHistory} className="flex-1 p-5" />);

  const loadingVersion = <Loading shape="lines" label={t.history.loadingVersion} />;
  // Said where the revision would be, so another one, or the other mode, can still be chosen.
  const problem = (error: unknown) =>
    error ? <p className={meta}>{wholeId(historyError(error))}</p> : null;

  return page(
    // Revisions on the left, the selected change on the right; stacked where the page is narrow: on
    // a phone, or beside the rail on a small window.
    <section
      className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-3 @min-[40rem]:grid-cols-[minmax(180px,260px)_minmax(0,1fr)] @min-[40rem]:grid-rows-none @min-[40rem]:gap-5"
      aria-label={t.editor.history}
    >
      <div className="flex min-h-0 flex-col gap-2 @max-[40rem]:max-h-[30dvh]">
        <SectionLabel>{t.history.revisions(revisions.length)}</SectionLabel>
        <ol className="relative flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          {revisions.map((r, i) => (
            <li key={r.id}>
              <Row
                render={(props) => <button type="button" {...props} />}
                current={r.id === selected}
                className="flex w-full flex-col gap-0.5 px-2.5 py-2 text-left"
                aria-current={r.id === selected}
                onClick={() => {
                  setChosen(r.id);
                  clear();
                }}
              >
                <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                  <span>{ago(r.updated_at)}</span>
                  {i === 0 && <MetaBadge variant="muted">{t.history.current}</MetaBadge>}
                </span>
                <span className={cn(meta, "flex flex-wrap items-center gap-1")}>
                  {r.author && r.author !== "human" ? (
                    <MetaBadge variant="secondary">{r.author}</MetaBadge>
                  ) : (
                    <span>{r.author || "human"}</span>
                  )}
                  <span>
                    · <span className="text-success">+{r.added}</span>{" "}
                    <span className="text-destructive">−{r.removed}</span>
                  </span>
                </span>
                <Via origin={r} className={meta} />
              </Row>
            </li>
          ))}
        </ol>
      </div>
      {entry && (
        <div
          data-slot="pad-history-sheet"
          className="flex min-h-0 min-w-0 flex-col rounded-lg border border-border bg-card"
        >
          <Tabs<Mode>
            className="flex min-h-0 min-w-0 flex-1 gap-0"
            value={mode}
            onValueChange={(v) => {
              setMode(v);
              clear();
            }}
          >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2 max-wide:px-3.5">
              <span className={meta}>
                {t.history.by(dateTime(entry.updated_at), writtenBy(entry), !!diff && !diff.from)}
              </span>
              <TabsList aria-label={t.history.showAs}>
                <TabsTrigger value="diff">{t.history.diff}</TabsTrigger>
                <TabsTrigger value="changes">{t.history.changes}</TabsTrigger>
                <TabsTrigger value="read">{t.editor.read}</TabsTrigger>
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
                  loadingVersion
                ))}
            </TabsContent>
            <TabsContent value="read" className={PANEL}>
              {problem(versionError ?? restoreError) ??
                (version ? <HistoryVersion revision={version} /> : loadingVersion)}
            </TabsContent>
          </Tabs>
        </div>
      )}
    </section>,
  );
}
