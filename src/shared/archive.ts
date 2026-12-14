// The export archive: the file `pad export` and the PWA write and every deployment reads, so a
// user can leave one deployment for another, or restore a backup years later. Its shape is
// specified in docs/export-format.md; the version moves only when an older reader would misread it.
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { ActivityAction, LegacyKind, type Note, NoteId, type View, ViewSnapshot } from "./domain";
import type { ErrorCode } from "./errors";
import type { ImportPart } from "./import-parts";
import { LEGACY_KINDS } from "./reference";
import { failedField, inputProblem } from "./validation";

export const ARCHIVE_FORMAT = "pad-export";
/** The newest version this code reads and writes. Version 1 was a bare array of notes. */
export const ARCHIVE_VERSION = 2;

/** What a server accepts in one import unless its operator says otherwise: generous, not unbounded. */
export const DEFAULT_MAX_IMPORT_BYTES = 64 * 1024 * 1024;

const Timestamp = Schema.String.pipe(
  Schema.check(Schema.makeFilter((s) => !Number.isNaN(Date.parse(s)) || "not a date")),
);
const NonEmpty = Schema.String.pipe(
  Schema.check(Schema.makeFilter((s) => s.trim() !== "" || "must not be empty")),
);
const Tags = Schema.mutable(Schema.Array(Schema.String));

/**
 * A revision as it was written: content as of `updated_at`. Its place in the list is its place in
 * the history (oldest first), so the database's own ids, which mean nothing elsewhere, stay out.
 */
export const ArchiveRevision = Schema.Struct({
  title: Schema.String,
  body: Schema.String,
  tags: Tags,
  /** Retired: written for older readers, read as the `reference` tag (shared/reference.ts). */
  kind: Schema.optionalKey(LegacyKind),
  author: Schema.String,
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
  /** Retired: written for older readers, read as the `reference` tag (shared/reference.ts). */
  kind: Schema.optionalKey(LegacyKind),
  author: Schema.optionalKey(Schema.String),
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
  /** How it is shown (shared/layouts.ts); left out or null, each device's own choice. */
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
  action: ActivityAction,
  target: Schema.String,
  detail: Schema.optionalKey(Schema.NullOr(ArchiveActivityDetail)),
  reviewed_at: Schema.optionalKey(Schema.NullOr(Timestamp)),
});
export type ArchiveActivity = typeof ArchiveActivity.Type;

/** A note as `GET /api/export` writes it: all of the note but what is derived on each read. */
export type ExportedNote = Omit<Note, "progress" | "subpages" | "space_id"> & {
  /** Retired: derived from the `reference` tag, for older readers (shared/reference.ts). */
  kind: LegacyKind;
  revisions?: ArchiveRevision[];
  /** Only on a note in the trash, written only when the export asks for those (`deleted=true`). */
  deleted_at?: string;
};

/** A view as `GET /api/export` writes it: `deleted_at` as on a note. */
export type ExportedView = View & { deleted_at?: string };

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
 * for a program or another language. `position` counts from 1 within the file's list, `id` is the
 * note's; a part that couldn't be read at all has neither.
 */
export type ImportFailure = {
  item: string;
  message: string;
  error: ErrorCode;
  part: ImportPart;
  position?: number;
  id?: string;
};

/** `POST /api/import`'s answer. `failed` names each item that could not be imported and why. */
export type ImportResult = ImportTally & {
  views: ImportTally;
  pins: ImportTally;
  activity?: ImportTally;
  failed: ImportFailure[];
};

/** What `parseArchive` reads: every part is a list, empty when the file has none of it. */
export type Archive = {
  version: number;
  notes: ArchiveNote[];
  views: ArchiveView[];
  pins: ArchivePin[];
  activity: ArchiveActivity[];
  /** True when the archive carried an `activity` list (even if empty); false on v1 or older v2. */
  hasActivity: boolean;
  /** Items that could not be read, each by its position ("note 3"): a bad one costs only itself. */
  rejected: ImportFailure[];
};

export type ArchiveRefusal = { code: "invalidImport" | "unsupportedFormat"; message: string };

export type ParsedArchive = { ok: true; archive: Archive } | ({ ok: false } & ArchiveRefusal);

const refuse = (code: ArchiveRefusal["code"], message: string): ParsedArchive => ({
  ok: false,
  code,
  message,
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Names the field that is wrong; `usual` covers the ones a part can't do without, and no object. */
const explainBeside =
  (required: string[], usual: string) => (_: unknown, error: Schema.SchemaError) => {
    const field = failedField(error);
    if (field === undefined || required.includes(field)) return usual;
    // A view's id is any string, unlike a note's.
    return field === "id" ? "id must be a string" : inputProblem(error);
  };

/** One kind of item: how it decodes, what its rejection says, and the rule beyond its shape. */
type Part<A> = {
  label: Exclude<ImportPart, "parent">;
  plural?: string;
  decode: (item: unknown) => Result.Result<A, Schema.SchemaError>;
  explain: (item: unknown, error: Schema.SchemaError) => string;
  check?: (read: A) => string | undefined;
};

const parts = {
  note: {
    label: "note",
    decode: Schema.decodeUnknownResult(ArchiveNote),
    explain: (item, error) => {
      if (!isObject(item)) return "not a note object";
      return failedField(error) === "kind"
        ? `kind must be one of: ${LEGACY_KINDS.join(", ")}`
        : inputProblem(error);
    },
    check: (note) =>
      note.body?.trim() || note.title?.trim() ? undefined : "needs a body or a title",
  } satisfies Part<ArchiveNote>,
  view: {
    label: "view",
    decode: Schema.decodeUnknownResult(ArchiveView),
    explain: explainBeside(["name", "query"], "name and query must be non-empty strings"),
  } satisfies Part<ArchiveView>,
  pin: {
    label: "pin",
    decode: Schema.decodeUnknownResult(ArchivePin),
    explain: explainBeside(["note_id"], "note_id must be a string"),
  } satisfies Part<ArchivePin>,
  activity: {
    label: "activity",
    plural: "activity",
    decode: Schema.decodeUnknownResult(ArchiveActivity),
    explain: (item, error) => (isObject(item) ? inputProblem(error) : "not an activity object"),
  } satisfies Part<ArchiveActivity>,
};

/** Reads `list` item by item: the ones that decode, and the rest into `rejected`. */
function readItems<A>(part: Part<A>, list: unknown, rejected: Archive["rejected"]): A[] {
  if (list === undefined) return [];
  if (!Array.isArray(list)) {
    rejected.push({
      item: part.label,
      message: `${part.plural ?? `${part.label}s`} must be a list`,
      error: "invalidImport",
      part: part.label,
    });
    return [];
  }
  const read: A[] = [];
  list.forEach((item: unknown, i) => {
    const decoded = part.decode(item);
    const message = Result.isFailure(decoded)
      ? part.explain(item, decoded.failure)
      : part.check?.(decoded.success);
    if (Result.isSuccess(decoded) && message === undefined) read.push(decoded.success);
    else
      rejected.push({
        item: `${part.label} ${i + 1}`,
        message: message ?? "",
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
        hasActivity: false,
        rejected,
      },
    };
  }
  if (!isObject(data))
    return refuse("invalidImport", "Expected a file made by `pad export`: an archive or an array.");
  if (data["format"] !== ARCHIVE_FORMAT)
    return refuse(
      "invalidImport",
      `Not a ${ARCHIVE_FORMAT} archive: its format is missing or wrong.`,
    );
  const { version } = data;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    return refuse("invalidImport", "The archive's version must be a whole number.");
  if (version > ARCHIVE_VERSION)
    return refuse(
      "unsupportedFormat",
      `This archive is version ${version}; this server reads up to version ${ARCHIVE_VERSION}. Update the server, or export again from one that writes a version it reads.`,
    );
  if (!Array.isArray(data["notes"]))
    return refuse("invalidImport", "The archive's notes must be a list.");
  return {
    ok: true,
    archive: {
      version,
      notes: readItems(parts.note, data["notes"], rejected),
      views: readItems(parts.view, data["views"], rejected),
      pins: readItems(parts.pin, data["pins"], rejected),
      activity: readItems(parts.activity, data["activity"], rejected),
      hasActivity: Array.isArray(data["activity"]),
      rejected,
    },
  };
}
