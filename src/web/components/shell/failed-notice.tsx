import { TriangleAlertIcon } from "lucide-react";

import { Button } from "@/web/components/shell/button";
import { useSaid } from "@/web/hooks/said.hook";
import { useStore } from "@/web/hooks/store.hook";
import { retrying, retryReads } from "@/web/lib/failed-reads";
import { t } from "@/web/lib/lang";

/**
 * A warning that the server didn't answer reads it was asked, with a way to ask again for all of
 * them: one for a screen, however many reads failed. It stays while the failure does.
 */
export function FailedNotice() {
  const title = useSaid(t.shell.failedTitle);
  const body = useSaid(t.shell.failedBody);
  const busy = useStore(retrying);
  return (
    <div
      data-slot="pad-failed-notice"
      className="flex flex-none flex-wrap items-center gap-3 rounded-lg border border-warning/50 bg-warning/10 p-3.5"
    >
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 flex-none self-start text-warning" />
      {/* Its room is kept from the start: the words arrive a frame later, to be read out. */}
      <output className="flex min-h-10 min-w-0 flex-1 basis-56 flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-caption text-pretty text-muted-foreground">{body}</span>
      </output>
      <Button variant="outline" disabled={busy} aria-busy={busy} onClick={() => void retryReads()}>
        {busy ? t.shell.retrying : t.shell.retry}
      </Button>
    </div>
  );
}
