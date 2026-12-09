import { RotateCcwIcon } from "lucide-react";

import { Button } from "@/web/components/shell/button";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import { ago, daysLeft } from "@/web/lib/listing";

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
  onRestore,
  onDelete,
}: {
  item: TrashItem;
  author: string | undefined;
  disabled: boolean;
  onRestore: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-border bg-card p-3.5 max-wide:p-3">
      <span className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <MetaBadge variant="muted">{item.kind === "note" ? "Note" : "View"}</MetaBadge>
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
          <span>Deleted {ago(item.deleted_at)}</span>
          <span aria-hidden>·</span>
          <span>{daysLeft(item.purge_at)}</span>
          {author && (
            <>
              <span aria-hidden>·</span>
              {author !== "human" ? (
                <MetaBadge variant="secondary">{author}</MetaBadge>
              ) : (
                <span>by human</span>
              )}
            </>
          )}
        </span>
      </span>
      <span className="flex max-w-full flex-wrap items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          aria-label={`Restore "${item.name}"`}
          disabled={disabled}
          onClick={onRestore}
        >
          <RotateCcwIcon />
          Restore
        </Button>
        <Button
          variant="outline"
          size="sm"
          destructive
          aria-label={`Delete "${item.name}" forever`}
          disabled={disabled}
          onClick={onDelete}
        >
          Delete forever
        </Button>
      </span>
    </li>
  );
}
