import { CopyIcon, WifiOffIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/web/components/shell/button";
import { Checkbox } from "@/web/components/shell/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/web/components/shell/dialog";
import { FormField } from "@/web/components/shell/form-field";
import { Notice } from "@/web/components/shell/notice";
import { Input } from "@/web/components/shell/text-input";
import { useOnline } from "@/web/hooks/online.hook";
import {
  copyLink,
  sharing,
  useShareActions,
  useShareOf,
  useSharePreview,
} from "@/web/hooks/shares.hook";
import { useStore } from "@/web/hooks/store.hook";
import type { Note } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { shareSet } from "@/web/lib/share-set";

/**
 * A note's read-only link: made, copied, revoked. Making one is a choice the person makes here,
 * never a side effect of a menu, since the note is then public to whoever holds the link.
 */
export function ShareDialog() {
  const note = useStore(sharing);
  // Still named while the dialog animates out.
  const [named, setNamed] = useState<Note | null>(null);
  if (note && note !== named) setNamed(note);
  return (
    <Dialog open={note !== null} onOpenChange={(open) => !open && sharing.set(null)}>
      <DialogContent className="sm:max-w-md">{named && <ShareBody note={named} />}</DialogContent>
    </Dialog>
  );
}

function ShareBody({ note }: { note: Note }) {
  const preview = useSharePreview(note.id).data;
  const share = useShareOf()(note.id) ?? preview?.share ?? null;
  const { share: makeLink, unshare, busy, making, revoking } = useShareActions();
  const online = useOnline();
  const [along, setAlong] = useState(true);
  const set = shareSet(preview);
  const disabled = !online || busy || !preview;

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

      <DialogFooter>
        {!online && (
          <Notice tone="warning" icon={WifiOffIcon} className="mr-auto">
            {t.share.offline}
          </Notice>
        )}
        {share ? (
          <Button
            destructive
            disabled={disabled && !revoking}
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
              void makeLink(note.id, along ? set.flags : { embeds: false, links: false })
            }
          >
            {t.share.create}
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
