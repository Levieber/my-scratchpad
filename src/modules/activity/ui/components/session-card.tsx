import { BotIcon, ChevronRightIcon } from "lucide-react";
import { useId } from "react";

import { originWords } from "@/modules/access/domain/author";
import { type ActivitySession, canRevert, changeNames } from "@/modules/activity/domain/activity";
import {
  AgentContextMenu,
  ReviewButton,
  RevertButton,
} from "@/modules/activity/ui/components/agent-actions";
import { ChangeRow } from "@/modules/activity/ui/components/change-row";
import { touched, unreviewed } from "@/modules/activity/ui/helpers/agents";
import { useAgentActions } from "@/modules/activity/ui/hooks/agents.hook";
import { Via } from "@/modules/notes/ui/components/origin";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { useTrash } from "@/modules/notes/ui/hooks/trash.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { DisclosureButton } from "@/shared/ui/components/controls/disclosure-button";
import { dictionary, t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * One agent's changes made together: who, how many, when and to what; opened, each change. It is
 * reviewed or undone whole from here, opened or not.
 */
export function SessionCard({
  session,
  open,
  onOpenChange,
}: {
  session: ActivitySession;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { author, entries, ended_at } = session;
  const { busy, working, review, revert } = useAgentActions();
  const disabled = !useOnline() || busy;
  const sessionWork = working(entries);
  const id = useId();
  const left = unreviewed(entries);
  const names = changeNames(entries, dictionary.activity);
  const trash = useTrash();
  const trashed = new Set([...(trash?.notes ?? []), ...(trash?.views ?? [])].map((x) => x.id));
  return (
    <AgentContextMenu
      review={left.length > 0 ? { label: t.agents.markSession, run: () => review(left) } : null}
      revert={
        entries.some(canRevert)
          ? { label: t.agents.revertSession, run: () => revert(entries) }
          : null
      }
      disabled={disabled}
      render={
        <li className="min-w-0 rounded-lg border border-border bg-card px-3.5 max-wide:px-3" />
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
          <DisclosureButton
            id={id}
            size="sm"
            aria-expanded={open}
            aria-controls={open ? `${id}-changes` : undefined}
            // Wraps rather than cut an agent's name short on a phone.
            className="-ml-1.5 h-auto min-h-8 max-w-full justify-start gap-1.5 self-start px-1.5 py-1"
            onClick={() => onOpenChange(!open)}
          >
            {/* Beside the name, also when the words after it wrap under it on a phone. */}
            <ChevronRightIcon
              className={cn("text-muted-foreground max-wide:self-start", open && "rotate-90")}
            />
            <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <MetaBadge variant="secondary" className="max-w-44 min-w-0">
                <BotIcon />
                <span className="min-w-0 truncate">{author}</span>
              </MetaBadge>
              <span className="min-w-0 text-left text-caption font-normal whitespace-normal text-muted-foreground tabular-nums">
                {t.agents.changeCount(entries.length)} · {ago(ended_at)}
                {originWords(session) && " · "}
                <Via origin={session} />
              </span>
            </span>
          </DisclosureButton>
          <p className="pl-6 text-sm wrap-anywhere">{touched(session)}</p>
        </div>
        <span className="flex max-w-full flex-wrap items-center gap-1.5">
          {left.length > 0 ? (
            <ReviewButton
              aria-describedby={id}
              disabled={disabled && !sessionWork.review}
              pending={sessionWork.review}
              onClick={() => review(left)}
            >
              <span className="max-wide:sr-only">{t.agents.markSession}</span>
              <span aria-hidden className="wide:hidden">
                {t.agents.markReviewed}
              </span>
            </ReviewButton>
          ) : (
            <span className="px-1 text-xs text-muted-foreground">{t.agents.reviewed}</span>
          )}
          {entries.some(canRevert) && (
            <RevertButton
              aria-describedby={id}
              disabled={disabled && !sessionWork.revert}
              pending={sessionWork.revert}
              onClick={() => revert(entries)}
            >
              <span className="max-wide:sr-only">{t.agents.revertSession}</span>
              <span aria-hidden className="wide:hidden">
                {t.agents.revert}
              </span>
            </RevertButton>
          )}
        </span>
      </div>
      {open && (
        <ul id={`${id}-changes`} aria-label={t.agents.changesBy(author)} className="min-w-0">
          {entries.map((e) => (
            <ChangeRow
              key={e.id}
              entry={e}
              name={names.get(e.id)!}
              trashed={trashed.has(e.target)}
              disabled={disabled}
              working={working([e])}
              onReview={() => review([e])}
              onRevert={() => revert([e])}
            />
          ))}
        </ul>
      )}
    </AgentContextMenu>
  );
}
