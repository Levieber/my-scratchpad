import { useState } from "react";

import type { useShareActions } from "@/modules/sharing/ui/hooks/shares.hook";
import type { Share } from "@/shared/domain/domain";
import { Switch } from "@/shared/ui/components/controls/switch";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import { t } from "@/shared/ui/helpers/lang";

/** Whether a link's address is one chat apps can preview, said by what that does. */
export const PreviewsSwitch = (props: {
  value: boolean;
  onValueChange: (on: boolean) => void;
  disabled?: boolean;
}) => (
  <Switch
    {...props}
    labelClassName="items-start"
    label={
      <span>
        {t.share.previews}
        <span className="block text-xs text-muted-foreground">{t.share.previewsExplained}</span>
      </span>
    }
  />
);

/**
 * The same choice for a link people may hold already. Turning previews on leaves the link as it
 * is; hosts may have logged it since, so turning them off takes a new one, which is asked first.
 */
export function SharePreviews({
  share,
  title,
  actions: { showPreviews, renew },
  disabled,
}: {
  share: Share;
  title: string;
  actions: Pick<ReturnType<typeof useShareActions>, "showPreviews" | "renew">;
  disabled: boolean;
}) {
  const [asking, setAsking] = useState(false);
  // The link may be ending: asked about it still, a yes would be for a link that is gone.
  if (asking && disabled) setAsking(false);
  return (
    <>
      <PreviewsSwitch
        value={share.address === "standard"}
        disabled={disabled}
        onValueChange={(on) => (on ? showPreviews(share.note_id, title) : setAsking(true))}
      />
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t.share.previewsOffTitle(title)}
        description={t.share.renewDescription}
        confirmLabel={t.share.previewsOff}
        onConfirm={() => renew(share.note_id, title)}
      />
    </>
  );
}
