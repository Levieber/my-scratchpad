import { TriangleAlertIcon } from "lucide-react";

import { Button } from "@/web/components/shell/button";
import { WarningCard } from "@/web/components/shell/warning-card";
import { useStore } from "@/web/hooks/store.hook";
import { retrying, retryReads } from "@/web/lib/failed-reads";
import { t } from "@/web/lib/lang";

/**
 * A warning that the server didn't answer reads it was asked, with a way to ask again for all of
 * them: one for a screen, however many reads failed. It stays while the failure does.
 */
export function FailedNotice() {
  const busy = useStore(retrying);
  return (
    <WarningCard
      slot="pad-failed-notice"
      icon={TriangleAlertIcon}
      title={t.shell.failedTitle}
      body={t.shell.failedBody}
      action={
        // Not disabled while it works: a disabled button would drop the keyboard's focus.
        <Button
          variant="outline"
          aria-disabled={busy}
          aria-busy={busy}
          className="aria-disabled:opacity-50"
          onClick={() => void retryReads()}
        >
          {busy ? t.shell.retrying : t.shell.retry}
        </Button>
      }
    />
  );
}
