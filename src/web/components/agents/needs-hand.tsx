import { ExternalLinkIcon } from "lucide-react";

import { changeName, changeNames, isViewChange, type RevertConflict } from "@/shared/activity";
import { ChangeParts } from "@/web/components/agents/change-detail";
import { Button } from "@/web/components/shell/button";
import { PageSection } from "@/web/components/shell/page";
import { dismissRevert, useUnfinishedRevert } from "@/web/hooks/agents.hook";
import { openNote } from "@/web/hooks/editor.hook";
import { hasMore, revertSummary } from "@/web/lib/agents";
import { ago } from "@/web/lib/listing";

const OPENABLE = new Set(["changedSince", "noEarlierVersion", "linkGone", "pageGone", "pinLimit"]);

/** A deletion is only left as it is while its note is in the trash, where it doesn't open. */
const inTrash = ({ entry }: RevertConflict) => entry.action === "note.delete";

/** After a revert that left something as it is: what, why, and what there is to undo by hand. */
export function NeedsHand() {
  const result = useUnfinishedRevert();
  if (!result) return null;
  const { reverted, needs_hand } = result;
  const names = changeNames(needs_hand.map((c) => c.entry));
  return (
    <PageSection id="needs-hand" title={`Needs a hand · ${needs_hand.length}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-l-3 border-border border-l-destructive bg-card p-3.5 max-wide:p-3">
        <output className="min-w-0 flex-1 basis-56 text-sm">
          {revertSummary(reverted.length, needs_hand.length)}
        </output>
        <Button variant="outline" size="sm" onClick={dismissRevert}>
          Dismiss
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
                <p className="text-sm font-semibold wrap-anywhere">{changeName(c.entry)}</p>
                <p className="text-xs text-muted-foreground">
                  {c.message}.
                  {c.changed &&
                    ` Changed by ${c.changed.author === "human" ? "you" : c.changed.author} ${ago(c.changed.at)}, after ${c.entry.author}'s change ${ago(c.entry.created_at)}.`}
                </p>
              </div>
              {!isViewChange(c.entry) && !inTrash(c) && OPENABLE.has(c.reason) && (
                <Button variant="outline" size="sm" onClick={() => void openNote(c.entry.target)}>
                  <ExternalLinkIcon />
                  Open note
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
