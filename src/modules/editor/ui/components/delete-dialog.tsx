import { useState } from "react";

import type { Note } from "@/app/ui/helpers/api";
import { deleting } from "@/modules/editor/ui/hooks/editor.hook";
import { isRecordPage } from "@/modules/notes/domain/records";
import { useCount } from "@/modules/notes/ui/hooks/notes.hook";
import { deleteNote } from "@/modules/notes/ui/hooks/trash.hook";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** Asks before a note is deleted. A dialog of the page, so it works in an installed PWA and on iOS. */
export function DeleteDialog() {
  const note = useStore(deleting);
  // Still named while the dialog animates out.
  const [named, setNamed] = useState<Note | null>(null);
  if (note && note !== named) setNamed(note);
  // What a page of records holds comes back into the lists when it is deleted.
  const holds = useCount(named && isRecordPage(named) ? `in:${named.id}` : null);
  return (
    <ConfirmDialog
      open={note !== null}
      onOpenChange={(open) => !open && deleting.set(null)}
      title={t.editor.deleteTitle(named?.title)}
      description={holds ? t.editor.deleteRecords(holds) : t.editor.deleteDescription}
      confirmLabel={t.common.delete}
      destructive
      onConfirm={() => {
        if (note) deleteNote(note);
      }}
    />
  );
}
