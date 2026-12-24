import { TriangleAlertIcon } from "lucide-react";

import { Button } from "@/shared/ui/components/controls/button";
import { WarningCard } from "@/shared/ui/components/messages/warning-card";
import { withReportableId } from "@/shared/ui/helpers/api-error";
import { firstFailure, retrying, retryReads } from "@/shared/ui/helpers/failed-reads";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

/**
 * A warning that the server didn't answer reads it was asked, with a way to ask again for all of
 * them: one for a screen, however many reads failed. It stays while the failure does.
 */
export function FailedNotice() {
  const busy = useStore(retrying);
  const failure = useStore(firstFailure);
  return (
    <WarningCard
      slot="pad-failed-notice"
      icon={TriangleAlertIcon}
      title={t.shell.failedTitle}
      body={withReportableId(t.shell.failedBody, failure)}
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
