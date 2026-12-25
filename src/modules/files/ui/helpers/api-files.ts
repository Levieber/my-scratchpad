import { params } from "@/app/ui/helpers/api-query";
import { filePath } from "@/modules/files/domain/files";
import type { FileList, StoredFile, Upload } from "@/modules/files/domain/schemas";
import { type Failure, persistReading, sendFile, type Wire } from "@/modules/files/domain/send";
import { ApiError, Offline, TimedOut } from "@/shared/ui/helpers/api-error";

/** Anything else, a sign-in that ended or a mistake of ours, isn't for asking again. */
export const failureOf = (e: unknown): Failure => {
  if (e instanceof Offline || e instanceof TimedOut) return { status: 0 };
  return e instanceof ApiError ? e : { status: 400 };
};

type Send = <T>(
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
  timeoutMs?: number,
  read?: "json" | "blob",
) => Promise<T>;

const wire = (req: Send): Wire => ({
  whole: (id, name, data, within) =>
    req<StoredFile>("POST", `/api/files?${params({ id, name })}`, data, {}, within),
  start: (upload, within) => req<Upload>("POST", "/api/files/uploads", upload, {}, within),
  part: (id, part, data, within) =>
    req<Upload>("PUT", `/api/files/uploads/${id}/parts/${part}`, data, {}, within),
  complete: (id, within) =>
    req<StoredFile>("POST", `/api/files/uploads/${id}/complete`, undefined, {}, within),
  failureOf,
});

/** The files of the notes: listed, read and sent. */
export const filesApi = (req: Send) => ({
  files: () => req<FileList>("GET", "/api/files"),
  deleteFile: (id: string) => req<void>("DELETE", `/api/files/${id}`),
  readFile: (id: string) =>
    persistReading(failureOf)((within) =>
      req<Blob>("GET", filePath(id), undefined, {}, within, "blob"),
    ),
  /** Under an id of the caller's, so sending it again is no second file. */
  uploadFile: (id: string, name: string, data: Blob, onShare?: (share: number) => void) =>
    sendFile({ id, name, data }, wire(req), undefined, onShare),
});
