import { useState } from "react";

import { ConfirmDialog } from "@/web/components/shell/confirm-dialog";
import { deleting } from "@/web/hooks/editor.hook";
import { useStore } from "@/web/hooks/store.hook";
import { deleteNote } from "@/web/hooks/trash.hook";
import type { Note } from "@/web/lib/api";

/** Asks before a note is deleted. A dialog of the page, so it works in an installed PWA and on iOS. */
export function DeleteDialog() {
  const note = useStore(deleting);
  // Still named while the dialog animates out.
  const [named, setNamed] = useState<Note | null>(null);
  if (note && note !== named) setNamed(note);
  return (
    <ConfirmDialog
      open={note !== null}
      onOpenChange={(open) => !open && deleting.set(null)}
      title={`Delete "${named?.title}"?`}
      description="It goes to Recently deleted with its history, where you can restore it for 30 days."
      confirmLabel="Delete"
      destructive
      onConfirm={() => {
        if (note) deleteNote(note);
      }}
    />
  );
}
