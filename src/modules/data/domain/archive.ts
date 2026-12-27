// The export archive: the file `pad export` and the PWA write and every deployment reads, so a
// user can leave one deployment for another, or restore a backup years later. Its shape is
// specified in contracts/export-format.md; the version moves only when an older reader would misread it.
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import { fileTypeOf, isFileName } from "@/modules/files/domain/files";
import {
  ActivityAction,
  LegacyKind,
  type Note,
  NoteId,
  type View,
  ViewSnapshot,
} from "@/shared/domain/domain";
import type { ErrorCode } from "@/shared/domain/errors";
import { type RuleName, ruled, type Ruled } from "@/shared/domain/rules";
import { failedField, inputRule } from "@/shared/domain/validation";

import type { ImportPart } from "./import-parts";

export const ARCHIVE_FORMAT = "pad-export";
/** The newest version this code reads and writes. Version 1 was a bare array of notes. */
export const ARCHIVE_VERSION = 2;

/** What a server accepts in one import unless its operator says otherwise: generous, not unbounded. */
export const DEFAULT_MAX_IMPORT_BYTES = 64 * 1024 * 1024;

/**
 * Any date a hand-written file may use, read as `toISOString()` writes it: the database compares
 * dates as text, so one in another form or time zone would list, or leave the trash, at the wrong
 * time.
 */
const Timestamp = Schema.String.pipe(
  Schema.check(Schema.makeFilter((s) => !Number.isNaN(Date.parse(s)) || "not a date")),
  Schema.decodeTo(
    Schema.String,
    SchemaTransformation.transform({
      decode: (s) => new Date(s).toISOString(),
      encode: (s) => s,
    }),
  ),
);
const NonEmpty = Schema.String.pipe(
  Schema.check(Schema.makeFilter((s) => s.trim() !== "" || "must not be empty")),
);
const Tags = Schema.mutable(Schema.Array(Schema.String));
// Where a write came from (access/domain/author.ts Origin); an archive from before it was recorded has
// none of it, which reads as null.
const OriginFields = {
  client: Schema.optionalKey(Schema.NullOr(Schema.String)),
  caller: Schema.optionalKey(Schema.NullOr(Schema.String)),
  model: Schema.optionalKey(Schema.NullOr(Schema.String)),
};

/**
 * A revision as it was written: content as of `updated_at`. Its place in the list is its place in
 * the history (oldest first), so the database's own ids, which mean nothing elsewhere, stay out.
 */
export const ArchiveRevision = Schema.Struct({
  title: Schema.String,
  body: Schema.String,
  tags: Tags,
  /** Retired: written for older readers, read as the `reference` tag (notes/domain/reference.ts). */
  kind: Schema.optionalKey(LegacyKind),
  author: Schema.String,
  ...OriginFields,
  updated_at: Timestamp,
  /** Left out, they are counted again from the bodies. */
  added: Schema.optionalKey(Schema.Number),
  removed: Schema.optionalKey(Schema.Number),
});
export type ArchiveRevision = typeof ArchiveRevision.Type;

/**
 * A note as an importer reads it. Only content is needed: whatever an archive leaves out is filled
 * in by the importer (a new id, the author sending it, the time of the import), so a hand-written
 * file and a version 1 export both import. `progress` is derived, never read.
 */
export const ArchiveNote = Schema.Struct({
  id: Schema.optionalKey(NoteId),
  title: Schema.optionalKey(Schema.String),
  body: Schema.optionalKey(Schema.String),
  tags: Schema.optionalKey(Tags),
  /** Retired: written for older readers, read as the `reference` tag (notes/domain/reference.ts). */
  kind: Schema.optionalKey(LegacyKind),
  author: Schema.optionalKey(Schema.String),
  ...OriginFields,
  created_at: Schema.optionalKey(Timestamp),
  updated_at: Schema.optionalKey(Timestamp),
  /** Oldest first. Without them the note's history starts at its current content. */
  revisions: Schema.optionalKey(Schema.Array(ArchiveRevision)),
  /** The page it was under, by its id in the same archive. */
  parent_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** When it went to the trash; left out (or null) while it isn't there. */
  deleted_at: Schema.optionalKey(Schema.NullOr(Timestamp)),
});
export type ArchiveNote = typeof ArchiveNote.Type;

export const ArchiveView = Schema.Struct({
  id: Schema.optionalKey(Schema.String),
  name: NonEmpty,
  query: NonEmpty,
  /** How it is shown (views/domain/layouts.ts); left out or null, each device's own choice. */
  layout: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** Its layouts' options, kept as written. */
  options: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  created_at: Schema.optionalKey(Timestamp),
  /** When it went to the trash; left out (or null) while it isn't there. */
  deleted_at: Schema.optionalKey(Schema.NullOr(Timestamp)),
});
export type ArchiveView = typeof ArchiveView.Type;

/** Pins in the order they were pinned. */
export const ArchivePin = Schema.Struct({
  note_id: Schema.String,
  pinned_at: Schema.optionalKey(Timestamp),
});
export type ArchivePin = typeof ArchivePin.Type;

/** What undoing an exported activity entry needs: `revision_index` replaces the database's revision id. */
export const ArchiveActivityDetail = Schema.Struct({
  /** 0-based index into the target note's exported `revisions` list (oldest first). */
  revision_index: Schema.optionalKey(
    Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  ),
  previous_parent_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  previous: Schema.optionalKey(ViewSnapshot),
  via: Schema.optionalKey(Schema.String),
});
export type ArchiveActivityDetail = typeof ArchiveActivityDetail.Type;

/**
 * One activity entry as written to an archive, oldest first. The database's own id and revision id
 * stay out, just like on revisions: the order is the log's order, and `revision_index` names the
 * target note's revision by position.
 */
export const ArchiveActivity = Schema.Struct({
  created_at: Timestamp,
  author: Schema.String,
  ...OriginFields,
  action: ActivityAction,
  target: Schema.String,
  detail: Schema.optionalKey(Schema.NullOr(ArchiveActivityDetail)),
  reviewed_at: Schema.optionalKey(Schema.NullOr(Timestamp)),
});
export type ArchiveActivity = typeof ArchiveActivity.Type;

/**
 * A file of the notes as an importer reads it: never its bytes, which come from the bucket
 * (files/server/restore.ts). Its type is its name's, and its size what the bucket says.
 */
export const ArchiveFile = Schema.Struct({
  id: NoteId,
  name: Schema.String.pipe(
    Schema.check(
      Schema.makeFilter((s) => (isFileName(s) && fileTypeOf(s) !== undefined) || "not a file name"),
    ),
  ),
  /** Of the bytes as they were uploaded, so the same upload is known again. */
  sha256: Schema.String.pipe(Schema.check(Schema.isPattern(/^[0-9a-f]{64}$/))),
  created_at: Schema.optionalKey(Timestamp),
});
export type ArchiveFile = typeof ArchiveFile.Type;

/** A note as `GET /api/export` writes it: all of the note but what is derived on each read. */
export type ExportedNote = Omit<Note, "progress" | "subpages" | "space_id"> & {
  /** Retired: derived from the `reference` tag, for older readers (notes/domain/reference.ts). */
  kind: LegacyKind;
  revisions?: ArchiveRevision[];
  /** Only on a note in the trash, written only when the export asks for those (`deleted=true`). */
  deleted_at?: string;
};

/** A view as `GET /api/export` writes it: `deleted_at` as on a note. */
export type ExportedView = View & { deleted_at?: string };

/** A file as `GET /api/export` writes it. */
export type ExportedFile = Required<ArchiveFile> & { type: string; bytes: number };

/** `GET /api/export`: what the importers above read back. */
export type ExportArchive = {
  format: typeof ARCHIVE_FORMAT;
  version: typeof ARCHIVE_VERSION;
  exported_at: string;
  /** Where it came from; for people, never read back. */
  source: { app_version: string };
  notes: ExportedNote[];
  views: ExportedView[];
  pins: { note_id: string; pinned_at: string }[];
  /** Oldest first. An export narrowed to some notes lists the files those mention. */
  files: ExportedFile[];
  /** Oldest first; present on whole exports, left out on filtered subsets (optional in v2). */
  activity?: ArchiveActivity[];
};

/** `GET /api/import`: what a client may send, and that this server imports at all. */
export type ImportLimits = {
  /** The archive versions it reads. */
  formats: number[];
  max_bytes: number;
};

/** How a part of an import went: what was written, and what was left as it was. */
export type ImportTally = { created: number; skipped: number };

/**
 * One item that could not be imported. `item` and `message` say it in English; the rest says it
 * for a program or another language. `position` counts from 1 within the archive's list, `id` is
 * the note's or the file's; a part that couldn't be read at all has neither.
 */
export type ImportFailure = {
  item: string;
  message: string;
  error: ErrorCode;
  part: ImportPart;
  /** The rule broken and what its sentence names (shared/domain/rules.ts), when the server has one. */
  rule?: RuleName;
  params?: readonly string[];
  position?: number;
  id?: string;
};

/** `POST /api/import`'s answer. `failed` names each item that could not be imported and why. */
export type ImportResult = ImportTally & {
  views: ImportTally;
  pins: ImportTally;
  activity?: ImportTally;
  /** Left out when the archive lists none. */
  files?: ImportTally;
  failed: ImportFailure[];
};

/** What `parseArchive` reads: every part is a list, empty when the file has none of it. */
export type Archive = {
  version: number;
  notes: ArchiveNote[];
  views: ArchiveView[];
  pins: ArchivePin[];
  activity: ArchiveActivity[];
  files: ArchiveFile[];
  /** True when the archive carried an `activity` list (even if empty); false on v1 or older v2. */
  hasActivity: boolean;
  /** Items that could not be read, each by its position ("note 3"): a bad one costs only itself. */
  rejected: ImportFailure[];
};

export type ArchiveRefusal = Ruled & { code: "invalidImport" | "unsupportedFormat" };

export type ParsedArchive = { ok: true; archive: Archive } | ({ ok: false } & ArchiveRefusal);

const refuse = (
  code: ArchiveRefusal["code"],
  rule: RuleName,
  ...params: string[]
): ParsedArchive => ({ ok: false, code, ...ruled(rule, ...params) });

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** The field that is wrong; `usual` covers the ones a part can't do without, and no object. */
const ruleBeside =
  (required: string[], usual: RuleName) =>
  (_: unknown, error: Schema.SchemaError): RuleName => {
    const field = failedField(error);
    if (field === undefined || required.includes(field)) return usual;
    // A view's id is any string, unlike a note's.
    return field === "id" ? "viewId" : inputRule(error);
  };

/** One kind of item: how it decodes, the rule its rejection breaks, and the one beyond its shape. */
type Part<A> = {
  label: Exclude<ImportPart, "parent">;
  list: RuleName;
  decode: (item: unknown) => Result.Result<A, Schema.SchemaError>;
  explain: (item: unknown, error: Schema.SchemaError) => RuleName;
  check?: (read: A) => RuleName | undefined;
};

const parts = {
  note: {
    label: "note",
    list: "noteList",
    decode: Schema.decodeUnknownResult(ArchiveNote),
    explain: (item, error) => {
      if (!isObject(item)) return "notANote";
      return failedField(error) === "kind" ? "kind" : inputRule(error);
    },
    check: (note) => (note.body?.trim() || note.title?.trim() ? undefined : "noteEmpty"),
  } satisfies Part<ArchiveNote>,
  view: {
    label: "view",
    list: "viewList",
    decode: Schema.decodeUnknownResult(ArchiveView),
    explain: ruleBeside(["name", "query"], "viewNameQuery"),
  } satisfies Part<ArchiveView>,
  pin: {
    label: "pin",
    list: "pinList",
    decode: Schema.decodeUnknownResult(ArchivePin),
    explain: ruleBeside(["note_id"], "pinNoteId"),
  } satisfies Part<ArchivePin>,
  activity: {
    label: "activity",
    list: "activityList",
    decode: Schema.decodeUnknownResult(ArchiveActivity),
    explain: (item, error) => (isObject(item) ? inputRule(error) : "notAnActivity"),
  } satisfies Part<ArchiveActivity>,
  file: {
    label: "file",
    list: "fileList",
    decode: Schema.decodeUnknownResult(ArchiveFile),
    explain: () => "notAFile",
  } satisfies Part<ArchiveFile>,
};

/** Reads `list` item by item: the ones that decode, and the rest into `rejected`. */
function readItems<A>(part: Part<A>, list: unknown, rejected: Archive["rejected"]): A[] {
  if (list === undefined) return [];
  if (!Array.isArray(list)) {
    rejected.push({
      item: part.label,
      ...ruled(part.list),
      error: "invalidImport",
      part: part.label,
    });
    return [];
  }
  const read: A[] = [];
  list.forEach((item: unknown, i) => {
    const decoded = part.decode(item);
    const rule = Result.isFailure(decoded)
      ? part.explain(item, decoded.failure)
      : part.check?.(decoded.success);
    if (Result.isSuccess(decoded) && rule === undefined) read.push(decoded.success);
    else
      rejected.push({
        item: `${part.label} ${i + 1}`,
        ...ruled(rule!),
        error: "invalidImport",
        part: part.label,
        position: i + 1,
      });
  });
  return read;
}

/**
 * Reads an archive of any version this code knows: a version 1 bare array, or a version 2 object.
 * A whole file is refused only when no part of it can be trusted (not an archive, or from a newer
 * version, which may mean things this code would misread); otherwise a bad item is rejected alone.
 * Unknown fields, in the archive or in an item, are left out, so a newer deployment's extra data
 * doesn't stop an older one from importing the rest. That is also how `hook_selections`, which
 * archives written while the agent hooks existed carry, is ignored.
 */
export function parseArchive(data: unknown): ParsedArchive {
  const rejected: Archive["rejected"] = [];
  if (Array.isArray(data)) {
    const notes = readItems(parts.note, data, rejected);
    return {
      ok: true,
      archive: {
        version: 1,
        notes,
        views: [],
        pins: [],
        activity: [],
        files: [],
        hasActivity: false,
        rejected,
      },
    };
  }
  if (!isObject(data)) return refuse("invalidImport", "notArchive");
  if (data["format"] !== ARCHIVE_FORMAT)
    return refuse("invalidImport", "wrongFormat", ARCHIVE_FORMAT);
  const { version } = data;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    return refuse("invalidImport", "badVersion");
  if (version > ARCHIVE_VERSION)
    return refuse("unsupportedFormat", "newerVersion", `${version}`, `${ARCHIVE_VERSION}`);
  if (!Array.isArray(data["notes"])) return refuse("invalidImport", "noteList");
  return {
    ok: true,
    archive: {
      version,
      notes: readItems(parts.note, data["notes"], rejected),
      views: readItems(parts.view, data["views"], rejected),
      pins: readItems(parts.pin, data["pins"], rejected),
      activity: readItems(parts.activity, data["activity"], rejected),
      files: readItems(parts.file, data["files"], rejected),
      hasActivity: Array.isArray(data["activity"]),
      rejected,
    },
  };
}
