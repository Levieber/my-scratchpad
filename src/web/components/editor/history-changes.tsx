import { useMemo } from "react";

import { RevisionArticle, SnapshotMarkdown } from "@/web/components/editor/history-version";
import type { FullRevision, NoteDiff } from "@/web/lib/api";
import { markChanges, type MarkedRun } from "@/web/lib/changes";
import { cn } from "@/web/lib/utils";

// A mark's first and last block keep no outer margin, so its tint fits what it marks; the tint
// reaches into the article's padding, so marked text lines up with the text around it.
const MARK = "-mx-2 my-1 block rounded-md px-2 py-px *:first:mt-0 *:last:mb-0";

function Run({ run }: { run: MarkedRun }) {
  const body = run.lines.join("\n");
  // A blank run renders as nothing: a tint around nothing would read as a change to nothing.
  if (!body.trim()) return null;
  const text = <SnapshotMarkdown body={body} />;
  if (run.mark === "kept") return <div>{text}</div>;
  return run.mark === "removed" ? (
    <del className={cn(MARK, "bg-destructive/14 decoration-destructive")}>{text}</del>
  ) : (
    <ins className={cn(MARK, "bg-success/14 no-underline")}>{text}</ins>
  );
}

/**
 * The chosen revision as Read shows it, with what it changed marked: added lines green, removed
 * ones struck where they were, and its title, kind and tags marked in its header. `previous` is
 * the revision before it, null for the first.
 */
export function HistoryChanges({
  revision,
  previous,
  changes,
}: {
  revision: FullRevision;
  previous: FullRevision | null;
  changes: NoteDiff["changes"];
}) {
  const runs = useMemo(
    () => markChanges(previous?.body ?? "", revision.body),
    [previous?.body, revision.body],
  );
  return (
    <RevisionArticle label="Changes in this version" revision={revision} changes={changes}>
      {runs.some((r) => r.mark !== "kept") ? (
        runs.map((run, i) => <Run key={i} run={run} />)
      ) : (
        <p className="text-muted-foreground">The text didn't change.</p>
      )}
    </RevisionArticle>
  );
}
