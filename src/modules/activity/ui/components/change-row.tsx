import type { ActivityEntry } from "@/app/ui/helpers/api";
import { canRevert, changeWords, isViewChange } from "@/modules/activity/domain/activity";
import {
  AgentContextMenu,
  ReviewButton,
  RevertButton,
} from "@/modules/activity/ui/components/agent-actions";
import { ChangeDetail } from "@/modules/activity/ui/components/change-detail";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { QuietLinkButton } from "@/shared/ui/components/content/quiet";
import { dictionary, t } from "@/shared/ui/helpers/lang";

/** What a change was made to: the note, to open it, or (a view, or in the trash) its name. */
function Target({
  entry,
  named,
  trashed,
}: {
  entry: ActivityEntry;
  named: string | null;
  trashed: boolean;
}) {
  if (named === null) return isViewChange(entry) ? t.agents.aView : t.agents.aNote;
  if (isViewChange(entry) || trashed)
    return (
      <>
        <span className="font-semibold">{named}</span>
        {trashed && <span className="text-muted-foreground"> {t.agents.inTrash}</span>}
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
  trashed,
  disabled,
  working,
  onReview,
  onRevert,
}: {
  entry: ActivityEntry;
  /** What tells it from the session's others. */
  name: string;
  /** Whether what it changed is in the trash now. */
  trashed: boolean;
  disabled: boolean;
  /** Which of its two actions is on its way to the server. */
  working: { review: boolean; revert: boolean };
  onReview: () => void;
  onRevert: () => void;
}) {
  const { verb, named, how } = changeWords(entry, dictionary.activity);
  return (
    <AgentContextMenu
      review={entry.reviewed_at ? null : { label: t.agents.markReviewed, run: onReview }}
      revert={canRevert(entry) ? { label: t.agents.revert, run: onRevert } : null}
      disabled={disabled}
      render={<li className="flex min-w-0 flex-col gap-2 border-t border-border py-2.5" />}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 flex-1 basis-56 text-sm wrap-anywhere">
          {verb} <Target entry={entry} named={named} trashed={trashed} />
          {how && ` ${how}`}
          <span className="text-xs text-muted-foreground"> · {ago(entry.created_at)}</span>
        </p>
        <span className="flex flex-wrap items-center gap-1.5">
          {entry.reviewed_at ? (
            <span className="text-xs text-muted-foreground">{t.agents.reviewed}</span>
          ) : (
            <ReviewButton
              aria-label={t.agents.markOne(name)}
              disabled={disabled && !working.review}
              pending={working.review}
              onClick={onReview}
            >
              {t.agents.markReviewed}
            </ReviewButton>
          )}
          {canRevert(entry) && (
            <RevertButton
              aria-label={t.agents.revertOne(name)}
              disabled={disabled && !working.revert}
              pending={working.revert}
              onClick={onRevert}
            >
              {t.agents.revert}
            </RevertButton>
          )}
        </span>
      </div>
      {!canRevert(entry) && (
        <p className="text-xs text-muted-foreground">
          {dictionary.activity.reasons.deletedForGood}.
        </p>
      )}
      <ChangeDetail entry={entry} name={name} />
    </AgentContextMenu>
  );
}
