import { timeZone } from "@/app/ui/helpers/time-zone";
// What the app does around export and import that isn't drawing: what to ask for, what to check
// before sending a file, and how to word the server's answer.
import type { ExportArchive, ImportResult, ImportTally } from "@/modules/data/domain/archive";
import { type Unpacked, unpackArchive } from "@/modules/data/domain/archive-files";
import { DamagedFile } from "@/modules/data/domain/tar";
import { timeZoneFor } from "@/modules/search/domain/query";
import { t } from "@/shared/ui/helpers/lang";

const MIB = 1024 * 1024;

/**
 * The address of an export: everything, or what a search lists; without history, or with
 * the trash, on request.
 */
export function exportPath(q: string, history: boolean, deleted = false) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  const zone = timeZoneFor(q, timeZone());
  if (zone) params.set("tz", zone);
  if (!history) params.set("history", "false");
  if (deleted) params.set("deleted", "true");
  const query = params.toString();
  return query ? `/api/export?${query}` : "/api/export";
}

/** Named for the day it was made, so a folder of backups sorts; a tar when it holds files. */
export const exportFilename = ({ exported_at, files }: ExportArchive) =>
  `pad-export-${exported_at.slice(0, 10)}.${files.length ? "tar" : "json"}`;

const megabytes = (bytes: number) => (bytes / MIB).toFixed(1).replace(/\.0$/, "");

/** Why a file of `size` bytes shouldn't be sent: more than the server takes. Null when it may. */
export function tooLarge(size: number, max: number | undefined) {
  if (max === undefined || size <= max) return null;
  return t.transfer.tooLarge(megabytes(size), megabytes(max));
}

/**
 * What a chosen file holds, or what to tell the person. The server judges the rest: it knows its
 * versions. Its limit is for the notes: files are sent one by one.
 */
export async function readImportFile(
  file: Blob,
  max: number | undefined,
): Promise<{ archive: unknown; files: Unpacked["files"] } | { error: string }> {
  try {
    const unpacked = await unpackArchive(file);
    if (!unpacked) return { error: t.transfer.notExport };
    const error = tooLarge(unpacked.json.size, max);
    if (error) return { error };
    return { archive: JSON.parse(await unpacked.json.text()), files: unpacked.files };
  } catch (e) {
    return { error: e instanceof DamagedFile ? t.transfer.damaged : t.transfer.notJson };
  }
}

// "2 pins imported, 1 already here": the part of an import that had something to say.
function line(kind: Parameters<typeof t.transfer.tally>[0], { created, skipped }: ImportTally) {
  return created || skipped ? [t.transfer.tally(kind, created, skipped)] : [];
}

/** The server's answer in sentences, a line per part that had something to say. */
export function importSummary(result: ImportResult) {
  const lines = [
    ...line("note", result),
    ...line("view", result.views),
    ...line("pin", result.pins),
    ...(result.files ? line("file", result.files) : []),
    ...(result.activity ? line("activity", result.activity) : []),
  ];
  return lines.length ? lines : [t.transfer.nothing];
}
