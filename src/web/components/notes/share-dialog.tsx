import { CopyIcon } from "lucide-react";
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
import { notesCount, shareSet } from "@/web/lib/share-set";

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
  const { share: makeLink, unshare, busy } = useShareActions();
  const online = useOnline();
  const [along, setAlong] = useState(true);
  const set = shareSet(preview);
  const disabled = !online || busy || !preview;

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">Share "{note.title}"</DialogTitle>
        <DialogDescription>
          {share
            ? "Anyone with this link can read the note as it is now, without your token. "
            : "Make a link anyone can open to read this note as it is now, without your token. "}
          They don't see its tags, author or history.
        </DialogDescription>
      </DialogHeader>

      {share && (
        <div className="flex items-end gap-2">
          <FormField label="Link" className="min-w-0 flex-1">
            <Input readOnly value={share.url} onFocus={(e) => e.currentTarget.select()} />
          </FormField>
          <Button variant="outline" onClick={() => void copyLink(share.url)}>
            <CopyIcon />
            Copy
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
              Also share the {notesCount(set.count)} {set.from}
              <span className="block text-xs text-muted-foreground">
                Otherwise only notes shared already can be opened from it; the page says the rest
                aren't shared.
              </span>
            </span>
          }
        />
      )}
      {set.count > 0 && share && (
        <p className="text-sm text-muted-foreground">
          {notesCount(set.count)} {set.from} {set.count === 1 ? "isn't" : "aren't"} shared, so the
          page leaves {set.count === 1 ? "it" : "them"} out.{" "}
          <Button
            variant="link"
            className="h-auto p-0"
            disabled={disabled}
            onClick={() => void makeLink(note.id, set.flags)}
          >
            Share them too
          </Button>
        </p>
      )}

      <DialogFooter>
        {!online && <p className="mr-auto text-sm text-destructive">Sharing needs the server.</p>}
        {share ? (
          <Button
            destructive
            disabled={disabled}
            onClick={() => {
              unshare(note.id);
              sharing.set(null);
            }}
          >
            Stop sharing
          </Button>
        ) : (
          <Button
            disabled={disabled}
            onClick={() =>
              void makeLink(note.id, along ? set.flags : { embeds: false, links: false })
            }
          >
            Create link
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
