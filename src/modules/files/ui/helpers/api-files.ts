import { params } from "@/app/ui/helpers/api-query";
import { filePath } from "@/modules/files/domain/files";
import type { FileList, StoredFile } from "@/modules/files/domain/schemas";

type Send = <T>(
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
  timeoutMs?: number,
  read?: "json" | "blob",
) => Promise<T>;

/** A file is as slow as the connection: it is given longer than an answer is. */
const TRANSFER_MS = 120_000;

/** The files of the notes: listed, read and sent. */
export const filesApi = (req: Send) => ({
  files: () => req<FileList>("GET", "/api/files"),
  readFile: (id: string) => req<Blob>("GET", filePath(id), undefined, {}, TRANSFER_MS, "blob"),
  /** Under an id of the caller's, so sending it again is no second file. */
  uploadFile: (id: string, name: string, data: Blob) =>
    req<StoredFile>("POST", `/api/files?${params({ id, name })}`, data, {}, TRANSFER_MS),
});
