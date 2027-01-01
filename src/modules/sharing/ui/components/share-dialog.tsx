import { CopyIcon, WifiOffIcon } from "lucide-react";
import { useState } from "react";

import { opensElsewhere } from "@/app/ui/helpers/routes";
import { openDoc } from "@/app/ui/hooks/route.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { PreviewsSwitch, SharePreviews } from "@/modules/sharing/ui/components/share-previews";
import { broughtIn, shareSet, textHiddenOf } from "@/modules/sharing/ui/helpers/share-set";
import {
  copyLink,
  type Sharing,
  sharing,
  useShareActions,
  useShareOf,
  useSharePreview,
  useShares,
} from "@/modules/sharing/ui/hooks/shares.hook";
import { docsPath } from "@/shared/domain/pages";
import { QuietLink } from "@/shared/ui/components/content/quiet";
import { Button } from "@/shared/ui/components/controls/button";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { FailedNotice } from "@/shared/ui/components/messages/failed-notice";
import { Notice } from "@/shared/ui/components/messages/notice";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/overlays/dialog";
import { failedReads } from "@/shared/ui/helpers/failed-reads";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** The page of the documentation that says why a visitor may see no text. */
const HELP = "sharing";

/**
 * A note's read-only link: made, copied, revoked. Making one is a choice the person makes here,
 * never a side effect of a menu, since the note is then public to whoever holds the link.
 */
export function ShareDialog() {
  const note = useStore(sharing);
  // Still named while the dialog animates out.
  const [named, setNamed] = useState<Sharing | null>(null);
  if (note && note !== named) setNamed(note);
  return (
    <Dialog open={note !== null} onOpenChange={(open) => !open && sharing.set(null)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        {named && <ShareBody note={named} />}
      </DialogContent>
    </Dialog>
  );
}

function ShareBody({ note }: { note: Sharing }) {
  const preview = useSharePreview(note.id).data;
  const share = useShareOf()(note.id) ?? preview?.share ?? null;
  const actions = useShareActions();
  const { share: makeLink, unshare, busy, shareAlone, making, revoking, leavingAlone } = actions;
  const online = useOnline();
  const failed = useStore(failedReads);
  const [along, setAlong] = useState(true);
  const [previews, setPreviews] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const set = shareSet(preview);
  const brought = broughtIn(useShares(), note.id);
  const hidden = textHiddenOf(note.id, preview, along && !share);
  // Ending a link needs nothing of the preview, which can be slow or fail.
  const blocked = !online || busy;
  const disabled = blocked || !preview;
  // As in `SharePreviews`: the link asked about may be ending.
  if (leaving && blocked) setLeaving(false);

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">{t.share.title(note.title)}</DialogTitle>
        <DialogDescription>
          {share ? t.share.existing : t.share.offer} {t.share.hidden}
        </DialogDescription>
      </DialogHeader>

      {share && (
        <div className="flex items-end gap-2">
          <FormField label={t.common.link} className="min-w-0 flex-1">
            <Input readOnly value={share.url} onFocus={(e) => e.currentTarget.select()} />
          </FormField>
          <Button variant="outline" onClick={() => void copyLink(share.url)}>
            <CopyIcon />
            {t.common.copy}
          </Button>
        </div>
      )}

      {/* The page's own notice is behind the dialog, and no link can be made meanwhile. */}
      {failed && !preview && !share && <FailedNotice />}

      {hidden.any && (
        <Notice tone="warning">
          {hidden.own && `${t.share.textHidden} `}
          {hidden.others.length > 0 &&
            `${t.share.textHiddenIn(hidden.others.length, hidden.named)} `}
          <QuietLink
            href={docsPath(HELP)}
            onClick={(event) => {
              if (opensElsewhere(event)) return;
              event.preventDefault();
              sharing.set(null);
              openDoc(HELP);
            }}
          >
            {t.share.textHiddenWhy}
          </QuietLink>
        </Notice>
      )}

      {set.count > 0 && !share && (
        <Checkbox
          className="mt-0.5 size-5"
          labelClassName="items-start"
          value={along}
          onValueChange={setAlong}
          label={
            <span>
              {t.share.also(set.count, set.flags.links, set.flags.embeds)}
              <span className="block text-xs text-muted-foreground">{t.share.otherwise}</span>
            </span>
          }
        />
      )}
      {set.count > 0 && share && (
        <p className="text-sm text-muted-foreground">
          {t.share.leftOut(set.count, set.flags.links, set.flags.embeds)}{" "}
          <Button
            variant="link"
            className="h-auto p-0"
            disabled={disabled && making !== note.id}
            pending={making === note.id}
            onClick={() => void makeLink(note.id, set.flags)}
          >
            {t.share.shareThem}
          </Button>
        </p>
      )}

      {brought > 0 && share && (
        <p className="text-sm text-muted-foreground">
          {t.share.sharedWith(brought)}{" "}
          <Button
            variant="link"
            className="h-auto p-0"
            disabled={blocked && leavingAlone !== note.id}
            pending={leavingAlone === note.id}
            onClick={() => setLeaving(true)}
          >
            {t.share.onlyThis}
          </Button>
        </p>
      )}

      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title={t.share.onlyThisTitle(note.title || t.common.untitled)}
        description={t.share.onlyThisDescription(brought)}
        confirmLabel={t.share.onlyThis}
        destructive
        onConfirm={() => shareAlone(note.id, note.title || t.common.untitled)}
      />

      {share ? (
        <SharePreviews
          share={share}
          title={note.title || t.common.untitled}
          actions={actions}
          disabled={blocked}
        />
      ) : (
        <PreviewsSwitch value={previews} onValueChange={setPreviews} />
      )}

      <DialogFooter>
        {!online && (
          <Notice tone="warning" icon={WifiOffIcon} className="mr-auto">
            {t.share.offline}
          </Notice>
        )}
        {share ? (
          <Button
            destructive
            disabled={blocked && !revoking}
            pending={revoking === note.id}
            onClick={() => {
              void unshare(note.id, note.title || t.common.untitled).then(
                (gone) => gone && sharing.set(null),
              );
            }}
          >
            {t.share.stop}
          </Button>
        ) : (
          <Button
            disabled={disabled && making !== note.id}
            pending={making === note.id}
            onClick={() =>
              void makeLink(note.id, {
                ...(along ? set.flags : {}),
                address: previews ? "standard" : "private",
              })
            }
          >
            {t.share.create}
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
