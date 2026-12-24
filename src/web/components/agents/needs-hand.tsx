import { ExternalLinkIcon } from "lucide-react";

import {
  changeName,
  changeNames,
  isViewChange,
  type RevertConflict,
} from "@/modules/activity/domain/activity";
import { ChangeParts } from "@/web/components/agents/change-detail";
import { Button } from "@/web/components/shell/button";
import { PageSection } from "@/web/components/shell/page";
import { dismissRevert, useUnfinishedRevert } from "@/web/hooks/agents.hook";
import { openNote } from "@/web/hooks/editor.hook";
import { hasMore, revertSummary } from "@/web/lib/agents";
import { dictionary, t } from "@/web/lib/lang";
import { ago } from "@/web/lib/listing";

/** Whether there is a note to open: a deletion is only left while its note is in the trash. */
const opens = ({ entry, reason }: RevertConflict) =>
  !isViewChange(entry) &&
  entry.action !== "note.delete" &&
  reason !== "deletedForGood" &&
  reason !== "inTrash";

/** After a revert that left something as it is: what, why, and what there is to undo by hand. */
export function NeedsHand() {
  const result = useUnfinishedRevert();
  if (!result) return null;
  const { reverted, needs_hand } = result;
  const names = changeNames(
    needs_hand.map((c) => c.entry),
    dictionary.activity,
  );
  return (
    <PageSection id="needs-hand" title={t.agents.needsHand(needs_hand.length)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-l-3 border-border border-l-destructive bg-card p-3.5 max-wide:p-3">
        <output className="min-w-0 flex-1 basis-56 text-sm">
          {revertSummary(reverted.length, needs_hand.length)}
        </output>
        <Button variant="outline" size="sm" onClick={dismissRevert}>
          {t.common.dismiss}
        </Button>
      </div>
      <ul className="flex flex-col gap-2">
        {needs_hand.map((c) => (
          <li
            key={c.entry.id}
            className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
                <p className="text-sm font-semibold wrap-anywhere">
                  {changeName(c.entry, dictionary.activity)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {/* A newer server may give a reason this build has no words for. */}
                  {Object.hasOwn(dictionary.activity.reasons, c.reason)
                    ? dictionary.activity.reasons[c.reason]
                    : c.message}
                  .
                  {c.changed &&
                    ` ${t.agents.changedBy(
                      c.changed.author === "human" ? null : c.changed.author,
                      ago(c.changed.at),
                      c.entry.author,
                      ago(c.entry.created_at),
                    )}`}
                </p>
              </div>
              {opens(c) && (
                <Button variant="outline" size="sm" onClick={() => void openNote(c.entry.target)}>
                  <ExternalLinkIcon />
                  {t.agents.openNote}
                </Button>
              )}
            </div>
            {hasMore(c.entry) && <ChangeParts change={c} name={names.get(c.entry.id)!} />}
          </li>
        ))}
      </ul>
    </PageSection>
  );
}
