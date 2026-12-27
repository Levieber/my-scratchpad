// An export with the files of its notes: a tar holding the JSON archive and each file's bytes, put
// together and taken apart by the client, so the server never holds a whole scratchpad at once
// (contracts/export-format.md).
import type { FileList, StoredFile } from "@/modules/files/domain/schemas";
import { ERROR_MESSAGES, type ErrorCode } from "@/shared/domain/errors";
import type { Said } from "@/shared/domain/rules";

import type { ExportArchive, ExportedFile, ImportFailure, ImportResult } from "./archive";
import { DamagedFile, isTar, readTar, type TarEntry, tarOf } from "./tar";

const ARCHIVE = "pad-export.json";

/** By its id, which is unique and plain; its name is in the archive. */
const entryOf = ({ id, name }: Pick<ExportedFile, "id" | "name">) =>
  `files/${id}${name.slice(name.lastIndexOf(".")).toLowerCase()}`;

export const archiveText = (archive: ExportArchive) => JSON.stringify(archive, null, 2) + "\n";

/** An export or import ended with `done` of its `total` files moved; `cause` says why. */
export class Cut extends Error {
  constructor(
    readonly done: number,
    readonly total: number,
    cause: unknown,
  ) {
    super("Cut on the way", { cause });
  }
}

const cutAt = (done: number, total: number) => (cause: unknown) => {
  throw new Cut(done, total, cause);
};

/**
 * The pieces of the tar. A file that can't be read is left out and told to `leftOut`: an export
 * goes on without it, as the rest is still worth having. Rejects with `Cut` when `read` does.
 */
export function packArchive(
  archive: ExportArchive,
  read: (file: ExportedFile) => Promise<Blob | undefined>,
  leftOut: (file: ExportedFile) => void,
) {
  async function* entries(): AsyncGenerator<TarEntry> {
    yield { name: ARCHIVE, data: new Blob([archiveText(archive)]) };
    for (const [done, file] of archive.files.entries()) {
      const data = await read(file).catch(cutAt(done, archive.files.length));
      if (data) yield { name: entryOf(file), data };
      else leftOut(file);
    }
  }
  return tarOf(entries(), new Date(archive.exported_at));
}

/** What an export's file holds: its JSON, and the bytes of files by id when it is a tar. Gzipped or not. */
export type Unpacked = { json: Blob; files: ReadonlyMap<string, Blob> };

/** The server's backups are gzipped, and are imported as they were downloaded. */
async function gunzipped(file: Blob): Promise<Blob> {
  const [first, second] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (first !== 0x1f || second !== 0x8b) return file;
  return new Response(file.stream().pipeThrough(new DecompressionStream("gzip")))
    .blob()
    .catch(() => Promise.reject(new DamagedFile()));
}

/** Undefined for a tar that isn't an export. Rejects with `DamagedFile`. */
export async function unpackArchive(chosen: Blob): Promise<Unpacked | undefined> {
  const file = await gunzipped(chosen);
  if (!(await isTar(file))) return { json: file, files: new Map() };
  const entries = await readTar(file);
  const json = entries.get(ARCHIVE);
  const files = new Map<string, Blob>();
  for (const [name, data] of entries) {
    const id = /^files\/([A-Za-z0-9_-]+)\.\w+$/.exec(name)?.[1];
    if (id) files.set(id, data);
  }
  return json && { json, files };
}

/** Why the server didn't take a file. */
export type Refused = Said & { error: ErrorCode; message: string };

export type FileApi = {
  /** Undefined from a server older than files. */
  list: () => Promise<FileList | undefined>;
  /** Rejects when the server didn't answer: the import then stops, and is safe to repeat. */
  upload: (id: string, name: string, data: Blob) => Promise<StoredFile | Refused>;
};

/** What an archive's `files` says, as far as sending them needs. */
const listed = (archive: unknown): { id: string; name: string }[] => {
  const files: unknown =
    archive && typeof archive === "object" && "files" in archive ? archive.files : undefined;
  return Array.isArray(files)
    ? files.filter((f) => typeof f?.id === "string" && typeof f?.name === "string")
    : [];
};

/**
 * Imports `archive`, its files sent first so the server finds them. What the server then says is
 * missing is told with the reason it wasn't taken, when that is known. Rejects with `Cut` once the
 * server has said what it has: importing the same archive again then goes on from there.
 */
export async function importWithFiles(
  archive: unknown,
  files: Unpacked["files"],
  api: FileApi,
  send: (archive: unknown) => Promise<ImportResult>,
): Promise<ImportResult> {
  const carried = listed(archive).filter(({ id }) => files.has(id));
  if (!carried.length) return send(archive);
  const refused = new Map<string, ImportFailure>();
  const refuse = (id: string, { error, ...said }: Refused) =>
    refused.set(id, { item: `file ${id}`, ...said, error, part: "file", id });

  const server = await api.list();
  const here = new Set(server?.files.map(({ id }) => id));
  let sent = 0;
  for (const [done, { id, name }] of carried.entries()) {
    if (here.has(id)) continue;
    if (!server?.enabled) {
      refuse(id, { error: "filesDisabled", message: ERROR_MESSAGES.filesDisabled });
      continue;
    }
    const answer = await api.upload(id, name, files.get(id)!).catch(cutAt(done, carried.length));
    if ("error" in answer) refuse(id, answer);
    else sent++;
  }

  const result = await send(archive).catch(cutAt(carried.length, carried.length));
  const told = new Set(refused.keys());
  return {
    ...result,
    // The server found the ones just sent already here.
    ...(result.files && {
      files: { created: result.files.created + sent, skipped: result.files.skipped - sent },
    }),
    failed: [
      ...result.failed.filter((f) => f.part !== "file" || !f.id || !told.has(f.id)),
      ...refused.values(),
    ],
  };
}
