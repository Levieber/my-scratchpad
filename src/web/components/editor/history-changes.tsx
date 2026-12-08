import { useMemo } from "react";

import {
  MARK_TINT,
  RevisionArticle,
  SnapshotMarkdown,
  SnapshotSuspense,
} from "@/web/components/editor/history-version";
import type { FullRevision, NoteDiff } from "@/web/lib/api";
import { markChanges, type MarkedRun } from "@/web/lib/changes";
import { cn } from "@/web/lib/utils";

// A mark's first and last block keep no outer margin, so its tint fits what it marks; the tint
// reaches into the article's padding, so marked text lines up with the text around it.
const MARK = "-mx-2 my-1 block rounded-md px-2 py-px *:first:mt-0 *:last:mb-0";

function Run({ run }: { run: MarkedRun }) {
  const text = <SnapshotMarkdown body={run.lines.join("\n")} />;
  if (run.mark === "kept") return <div>{text}</div>;
  const Tag = run.mark === "removed" ? "del" : "ins";
  return <Tag className={cn(MARK, MARK_TINT[run.mark])}>{text}</Tag>;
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
  // A blank run renders as nothing (a tint around nothing would read as a change to nothing), so a
  // change of only blank lines is said rather than shown.
  const shown = runs.filter((r) => r.lines.some((l) => l.trim()));
  const message = !runs.some((r) => r.mark !== "kept")
    ? "The text didn't change."
    : !shown.some((r) => r.mark !== "kept")
      ? "Only blank lines changed."
      : null;
  return (
    <RevisionArticle label="Changes in this version" revision={revision} changes={changes}>
      {message ? (
        <p className="text-muted-foreground">{message}</p>
      ) : (
        <SnapshotSuspense>
          {shown.map((run, i) => (
            <Run key={i} run={run} />
          ))}
        </SnapshotSuspense>
      )}
    </RevisionArticle>
  );
}
