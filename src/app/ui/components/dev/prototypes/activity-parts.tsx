import {
  BotIcon,
  CalendarClockIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  Undo2Icon,
  UserIcon,
} from "lucide-react";

import { Badge } from "@/shared/ui/components/content/badge";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { cn } from "@/shared/ui/helpers/utils";

import type { ActivityItem } from "./activity-data";

export function ActivityCard({
  item,
  open,
  onToggle,
  onReview,
  onUndo,
}: {
  item: ActivityItem;
  open: boolean;
  onToggle: () => void;
  onReview: () => void;
  onUndo: () => void;
}) {
  const ActorIcon =
    item.actorKind === "agent"
      ? BotIcon
      : item.actorKind === "schedule"
        ? CalendarClockIcon
        : UserIcon;
  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-border bg-card p-3.5",
        item.actorKind === "agent" && !item.reviewed && "border-l-4 border-l-primary",
      )}
    >
      <div className="flex flex-col gap-2 wide:flex-row wide:items-start wide:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <Button
            size="sm"
            variant="ghost"
            className="flex-none px-1.5"
            aria-expanded={open}
            aria-label={open ? `Hide diff for ${item.summary}` : `Show diff for ${item.summary}`}
            onClick={onToggle}
          >
            {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
          </Button>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <MetaBadge variant={item.actorKind === "agent" ? "secondary" : "muted"}>
                <ActorIcon aria-hidden="true" className="size-3" />
                {item.actorLabel}
              </MetaBadge>
              <MetaBadge variant="muted">{item.client}</MetaBadge>
              <MetaBadge variant="muted">{item.space}</MetaBadge>
              {item.actorKind === "agent" && !item.reviewed && (
                <Badge variant="default">Unreviewed</Badge>
              )}
              {item.reverted && <Badge variant="outline">Undone</Badge>}
              <span className="text-xs text-muted-foreground tabular-nums">{item.when}</span>
            </div>
            <p className="text-sm wrap-anywhere">{item.summary}</p>
          </div>
        </div>
        {item.actorKind === "agent" && !item.reverted && (
          <div className="flex flex-wrap items-center gap-1.5">
            {!item.reviewed && (
              <Button size="sm" variant="outline" onClick={onReview}>
                <CheckIcon />
                Mark reviewed
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={onUndo}>
              <Undo2Icon />
              Undo
            </Button>
          </div>
        )}
      </div>

      {open && (
        <div className="flex flex-col gap-2 border-t border-border pt-2.5">
          {item.changes.map((chg) => (
            <div key={chg.target} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-medium">{chg.target}</span>
                <span className="text-muted-foreground">({chg.action})</span>
              </div>
              <div className="overflow-x-auto rounded-md border border-border bg-background font-mono text-xs">
                {chg.removed.map((line) => (
                  <div
                    key={line}
                    className="border-l-3 border-l-destructive bg-diff-del px-2.5 py-1 wrap-anywhere"
                  >
                    − {line}
                  </div>
                ))}
                {chg.added.map((line) => (
                  <div
                    key={line}
                    className="border-l-3 border-l-success bg-diff-add px-2.5 py-1 wrap-anywhere"
                  >
                    + {line}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </li>
  );
}
