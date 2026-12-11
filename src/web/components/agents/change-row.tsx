import { CheckIcon, Undo2Icon } from "lucide-react";

import { changeWords, isViewChange } from "@/shared/activity";
import { ChangeDetail } from "@/web/components/agents/change-detail";
import { Button } from "@/web/components/shell/button";
import { QuietButton, QuietLinkButton } from "@/web/components/shell/quiet";
import { openNote } from "@/web/hooks/editor.hook";
import { useTrash } from "@/web/hooks/trash.hook";
import { canRevert } from "@/web/lib/agents";
import type { ActivityEntry } from "@/web/lib/api";
import { ago } from "@/web/lib/listing";

/** What a change was made to: the note, to open it, or (a view, or in the trash) its name. */
function Target({ entry, named }: { entry: ActivityEntry; named: string | null }) {
  const trash = useTrash();
  if (named === null) return isViewChange(entry) ? "a view" : "a note";
  const trashed = [...(trash?.notes ?? []), ...(trash?.views ?? [])].some(
    (t) => t.id === entry.target,
  );
  if (isViewChange(entry) || trashed)
    return (
      <>
        <span className="font-semibold">{named}</span>
        {trashed && <span className="text-muted-foreground"> (in Trash)</span>}
      </>
    );
  return (
    <QuietLinkButton
      className="text-left font-semibold whitespace-normal text-foreground wrap-anywhere"
      onClick={() => void openNote(entry.target)}
    >
      {named}
    </QuietLinkButton>
  );
}

/** One change of an open session: what it did, and reviewing or undoing it alone. */
export function ChangeRow({
  entry,
  name,
  disabled,
  onReview,
  onRevert,
}: {
  entry: ActivityEntry;
  /** What tells it from the session's others. */
  name: string;
  disabled: boolean;
  onReview: () => void;
  onRevert: () => void;
}) {
  const { verb, named, how } = changeWords(entry);
  return (
    <li className="flex min-w-0 flex-col gap-2 border-t border-border py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 flex-1 basis-56 text-sm wrap-anywhere">
          {verb} <Target entry={entry} named={named} />
          {how && ` ${how}`}
          <span className="text-xs text-muted-foreground"> · {ago(entry.created_at)}</span>
        </p>
        <span className="flex flex-wrap items-center gap-1.5">
          {entry.reviewed_at ? (
            <span className="text-xs text-muted-foreground">Reviewed</span>
          ) : (
            <QuietButton
              aria-label={`Mark ${name} reviewed`}
              disabled={disabled}
              onClick={onReview}
            >
              <CheckIcon />
              Mark reviewed
            </QuietButton>
          )}
          {canRevert(entry) && (
            <Button
              variant="ghost"
              size="xs"
              destructive
              aria-label={`Revert ${name}`}
              className="text-destructive"
              disabled={disabled}
              onClick={onRevert}
            >
              <Undo2Icon />
              Revert
            </Button>
          )}
        </span>
      </div>
      {!canRevert(entry) && (
        <p className="text-xs text-muted-foreground">
          This can't be reverted: only a backup still has it (docs/backups.md).
        </p>
      )}
      <ChangeDetail entry={entry} name={name} />
    </li>
  );
}
