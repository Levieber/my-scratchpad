import { ClockIcon, SquareCheckIcon } from "lucide-react";

import { progress } from "@/modules/notes/domain/checklist";
import { ago, dateTime } from "@/modules/notes/ui/helpers/listing";
import { minutesToRead } from "@/modules/sharing/ui/helpers/shared-reading";
import type { SharedNote } from "@/shared/domain/domain";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { t } from "@/shared/ui/helpers/lang";

const ITEM = "inline-flex min-h-6 items-center gap-1.5";

/**
 * The quiet line above a shared note: when it changed, how long it takes to read and how far its
 * tasks are. All of it comes from what the visitor is reading, so it tells nothing more.
 */
export function SharedMeta({ note }: { note: SharedNote }) {
  const { done, total } = progress(note.body);
  const when = t.visitor.updated(dateTime(note.updated_at));
  return (
    <div
      data-slot="pad-shared-meta"
      className="mb-4 flex flex-wrap gap-x-3.5 border-b border-border pb-3 text-xs text-muted-foreground tabular-nums"
    >
      <Hint label={when}>
        <time dateTime={note.updated_at} className={ITEM}>
          <ClockIcon className="size-3.5" aria-hidden />
          <span className="print:hidden">{t.visitor.updated(ago(note.updated_at))}</span>
          {/* On paper, "an hour ago" is an hour from nothing. */}
          <span className="hidden print:inline">{when}</span>
        </time>
      </Hint>
      <span className={ITEM}>{t.visitor.minutesToRead(minutesToRead(note.body))}</span>
      {total > 0 && (
        <span className={ITEM}>
          <SquareCheckIcon className="size-3.5" aria-hidden />
          {t.visitor.tasks(done, total)}
        </span>
      )}
    </div>
  );
}
