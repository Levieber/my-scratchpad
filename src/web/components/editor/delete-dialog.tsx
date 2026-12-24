import { useState } from "react";

import { isRecordPage } from "@/modules/notes/domain/records";
import { ConfirmDialog } from "@/web/components/shell/confirm-dialog";
import { deleting } from "@/web/hooks/editor.hook";
import { useCount } from "@/web/hooks/notes.hook";
import { useStore } from "@/web/hooks/store.hook";
import { deleteNote } from "@/web/hooks/trash.hook";
import type { Note } from "@/web/lib/api";
import { t } from "@/web/lib/lang";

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
