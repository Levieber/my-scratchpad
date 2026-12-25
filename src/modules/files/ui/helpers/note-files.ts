// What a note knows of its files while it shows them.
import { createContext } from "react";

import type { StoredFile } from "@/modules/files/domain/schemas";
import type { Upload } from "@/modules/files/ui/helpers/uploads";

export type NoteFiles = {
  find: (id: string) => StoredFile | undefined;
  /** Whether the server has said which files there are. */
  known: boolean;
  /** One this device is still sending. */
  upload: (id: string) => Upload | undefined;
  tryAgain: (id: string) => void;
};

/** The files a note shows; null where they are only named (a card's glimpse, a shared note). */
export const NoteFilesContext = createContext<NoteFiles | null>(null);

export const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" };
