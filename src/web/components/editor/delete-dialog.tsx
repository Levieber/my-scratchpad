import { useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/web/components/ui/alert-dialog";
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
    <AlertDialog open={note !== null} onOpenChange={(open) => !open && deleting.set(null)}>
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Delete "{named?.title}"?</AlertDialogTitle>
          <AlertDialogDescription>
            It goes to Recently deleted with its history, where you can restore it for 30 days.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (note) deleteNote(note);
              deleting.set(null);
            }}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
