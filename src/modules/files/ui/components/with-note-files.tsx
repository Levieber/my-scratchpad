import type { ReactNode } from "react";

import { NoteFilesContext } from "@/modules/files/ui/components/note-file";
import { useNoteFiles } from "@/modules/files/ui/hooks/note-files.hook";

/** Shows the files of `body` in the note rendered inside. */
export function WithNoteFiles({ body, children }: { body: string; children: ReactNode }) {
  const files = useNoteFiles(body);
  return <NoteFilesContext.Provider value={files}>{children}</NoteFilesContext.Provider>;
}
