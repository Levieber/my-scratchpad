// What the operator sets and a page may name, as `<<setting:file-limit>>`: a line here for each, as
// a person reads it. Every account reads the pages, so never a secret.
import { DEFAULT_FILE_LIMITS, type FileLimits } from "@/modules/files/domain/files";
import { formatBytes } from "@/shared/domain/format-bytes";

export type DocsSettings = Readonly<Record<string, string>>;

export const docsSettings = ({ fileLimits }: { fileLimits: FileLimits }): DocsSettings => ({
  "file-limit": formatBytes(fileLimits.maxBytes),
  "file-space": formatBytes(fileLimits.quotaBytes),
});

/** Those of a server whose operator set nothing. */
export const DEFAULT_SETTINGS = docsSettings({ fileLimits: DEFAULT_FILE_LIMITS });
