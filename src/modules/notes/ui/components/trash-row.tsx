import { RotateCcwIcon } from "lucide-react";

import { ago, daysLeft } from "@/modules/notes/ui/helpers/listing";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { t } from "@/shared/ui/helpers/lang";

/** One thing in the trash, as the page lists it and acts on it. */
export type TrashItem = {
  kind: "note" | "view";
  id: string;
  name: string;
  query?: string;
  layout?: string;
  deleted_at: string;
  purge_at: string;
};

/** One deleted note or view in Trash: kind pill, timing, author badge, Restore and Delete forever. */
export function TrashRow({
  item,
  author,
  disabled,
  working,
  onRestore,
  onDelete,
}: {
  item: TrashItem;
  author: string | undefined;
  disabled: boolean;
  /** What this row is waiting on the server for, if anything. */
  working: "restore" | "purge" | null;
  onRestore: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-border bg-card p-3.5 max-wide:p-3">
      <span className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <MetaBadge variant="muted">
            {item.kind === "note" ? t.trash.note : t.trash.view}
          </MetaBadge>
          <span className="min-w-0 truncate text-sm font-semibold">{item.name}</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
          {item.query && (
            <>
              <span className="truncate font-mono">{item.query}</span>
              <span aria-hidden>·</span>
            </>
          )}
          {item.layout && (
            <>
              <span>{item.layout}</span>
              <span aria-hidden>·</span>
            </>
          )}
          <span>{t.trash.deletedAgo(ago(item.deleted_at))}</span>
          <span aria-hidden>·</span>
          <span>{daysLeft(item.purge_at)}</span>
          {author && (
            <>
              <span aria-hidden>·</span>
              {author !== "human" ? (
                <MetaBadge variant="secondary">{author}</MetaBadge>
              ) : (
                <span>{t.trash.byHuman}</span>
              )}
            </>
          )}
        </span>
      </span>
      <span className="flex max-w-full flex-wrap items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          aria-label={t.trash.restoreOf(item.name)}
          disabled={disabled && working !== "restore"}
          pending={working === "restore"}
          onClick={onRestore}
        >
          <RotateCcwIcon />
          {t.common.restore}
        </Button>
        <Button
          variant="outline"
          size="sm"
          destructive
          aria-label={t.trash.foreverOf(item.name)}
          disabled={disabled && working !== "purge"}
          pending={working === "purge"}
          onClick={onDelete}
        >
          {t.trash.forever}
        </Button>
      </span>
    </li>
  );
}
