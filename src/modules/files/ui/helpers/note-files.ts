// What a note knows of its files while it shows them.
import { createContext } from "react";

import type { StoredFile } from "@/modules/files/domain/schemas";
import type { Upload } from "@/modules/files/ui/helpers/uploads";

export type ShownFile = Pick<StoredFile, "id" | "name" | "type" | "bytes">;

export type ReadFile = (id: string) => Promise<Blob>;

export type NoteFiles = {
  find: (id: string) => ShownFile | undefined;
  /** Whether the server has said which files there are. */
  known: boolean;
  /** One this device is still sending. */
  upload: (id: string) => Upload | undefined;
  tryAgain: (id: string) => void;
  /**
   * How a visitor's page reads a file, since an address alone can't carry a link's secret; absent
   * in the app, where a file's address opens it.
   */
  read?: ReadFile;
};

/** The files a note shows; null where they are only named (a card's glimpse). */
export const NoteFilesContext = createContext<NoteFiles | null>(null);

export const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" };
