import type { ExportArchive, ImportLimits, ImportResult } from "@/modules/data/domain/archive";
import { exportPath } from "@/modules/data/ui/helpers/transfer";

type Send = <T>(
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
  timeoutMs?: number,
) => Promise<T>;

/** An archive is as large as the notes: its export and import are given longer. */
const ARCHIVE_MS = 120_000;

/** The archive of the notes: taken out and put back. */
export const dataApi = (req: Send) => ({
  /** Every note a search lists (all, for none), with their history unless off, the trash if asked. */
  exportArchive: (q: string, history: boolean, deleted = false) =>
    req<ExportArchive>("GET", exportPath(q, history, deleted), undefined, {}, ARCHIVE_MS),
  importLimits: () => req<ImportLimits>("GET", "/api/import"),
  importArchive: (archive: unknown) =>
    req<ImportResult>("POST", "/api/import", archive, {}, ARCHIVE_MS),
});
