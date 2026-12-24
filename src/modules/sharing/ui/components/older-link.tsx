import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";

import type { useShareActions } from "@/modules/sharing/ui/hooks/shares.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import { t } from "@/shared/ui/helpers/lang";

/** What to do with a link whose address nobody chose: keep it as it is, or have a private one. */
export function OlderLink({
  noteId,
  title,
  actions: { showPreviews, renew, busy, standardizing, renewing },
  online,
}: {
  noteId: string;
  title: string;
  actions: ReturnType<typeof useShareActions>;
  online: boolean;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label={t.share.keepOf(title)}
        disabled={!online || (busy && standardizing !== noteId)}
        pending={standardizing === noteId}
        onClick={() => showPreviews(noteId, title)}
      >
        {t.share.keep}
      </Button>
      <Button
        variant="outline"
        size="sm"
        aria-label={t.share.renewOf(title)}
        disabled={!online || (busy && renewing !== noteId)}
        pending={renewing === noteId}
        onClick={() => setAsking(true)}
      >
        <RefreshCwIcon />
        {t.share.renew}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t.share.renewTitle(title)}
        description={t.share.renewDescription}
        confirmLabel={t.share.renew}
        onConfirm={() => renew(noteId, title)}
      />
    </>
  );
}
