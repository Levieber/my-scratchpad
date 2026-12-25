import type { ReactNode } from "react";

import type { NoteFiles, ReadFile } from "@/modules/files/ui/helpers/note-files";
import { openFile } from "@/modules/files/ui/helpers/open-file";

/** A file named in a visitor's text: a button, since its address alone would be refused. */
export function FileLink({
  id,
  files,
  read,
  className,
  children,
}: {
  id: string;
  files: NoteFiles;
  read: ReadFile;
  className: string;
  children: ReactNode;
}) {
  const file = files.find(id);
  if (!file) return <span>{children}</span>;
  return (
    <button
      type="button"
      className={`${className} cursor-pointer`}
      onClick={() => void openFile(file, read)}
    >
      {children}
    </button>
  );
}
