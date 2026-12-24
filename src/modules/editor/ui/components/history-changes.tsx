import { useMemo } from "react";

import type { FullRevision, NoteDiff } from "@/app/ui/helpers/api";
import {
  RevisionArticle,
  SnapshotMarkdown,
  SnapshotSuspense,
} from "@/modules/editor/ui/components/history-version";
import { markChanges, type MarkedRun } from "@/modules/editor/ui/helpers/changes";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

// GitHub's way: a 3 px bar beside what changed, the prose itself uncoloured; a removed block also
// muted and struck. The bar sits in the article's padding, so marked text lines up with the text
// around it; a mark's first and last block keep no outer margin, so the bar fits what it marks.
const MARK =
  "-mx-3 my-1.5 block border-l-3 pr-3 pl-[calc(--spacing(3)-3px)] *:first:mt-0 *:last:mb-0";
const BAR = {
  added: "border-success no-underline",
  removed: "border-destructive text-muted-foreground line-through decoration-destructive",
};

function Run({ run }: { run: MarkedRun }) {
  const text = <SnapshotMarkdown body={run.lines.join("\n")} />;
  if (run.mark === "kept") return <div>{text}</div>;
  const Tag = run.mark === "removed" ? "del" : "ins";
  return <Tag className={cn(MARK, BAR[run.mark])}>{text}</Tag>;
}

/**
 * The chosen revision as Read shows it, with what it changed marked: a green bar beside added
 * lines, a red one beside removed ones, struck where they were, and its title, kind and tags
 * marked in its header. `previous` is the revision before it, null for the first.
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
  // A blank run renders as nothing (a bar beside nothing would read as a change to nothing), so a
  // change of only blank lines is said rather than shown.
  const shown = runs.filter((r) => r.lines.some((l) => l.trim()));
  const message = !runs.some((r) => r.mark !== "kept")
    ? t.history.unchanged
    : !shown.some((r) => r.mark !== "kept")
      ? t.history.blankOnly
      : null;
  return (
    <RevisionArticle label={t.history.changesIn} revision={revision} changes={changes}>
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
