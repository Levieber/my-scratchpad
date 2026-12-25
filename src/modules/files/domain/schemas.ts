// A file as the API answers it. The PWA takes only the types, as it doesn't bundle Effect.
import * as Schema from "effect/Schema";

import { NOTE_ID } from "@/shared/domain/ids";

export const StoredFile = Schema.Struct({
  id: Schema.String,
  /** Where it is read, on this server. */
  url: Schema.String,
  name: Schema.String,
  type: Schema.String,
  bytes: Schema.Int,
  created_at: Schema.String,
});
export type StoredFile = typeof StoredFile.Type;

/** A note that mentions a file: in its text, there but in the trash, or only in an older version. */
const FileUse = Schema.Struct({
  id: Schema.String,
  /** Null for a credential that can't read notes. */
  title: Schema.NullOr(Schema.String),
  where: Schema.Literals(["note", "trash", "history"]),
});
export type FileUse = typeof FileUse.Type;

const ListedFile = Schema.Struct({
  ...StoredFile.fields,
  used_in: Schema.Array(FileUse),
  /** When it is removed unless a note mentions it by then; null while anything uses it. */
  remove_at: Schema.NullOr(Schema.String),
});
export type ListedFile = typeof ListedFile.Type;

/** It opens no more and takes no room; a note that mentions it again brings it back. */
const RemovedFile = Schema.Struct({
  ...StoredFile.fields,
  removed_at: Schema.String,
  /** The earliest its bytes are deleted: later while an older backup still lists it. */
  erase_at: Schema.String,
});
export type RemovedFile = typeof RemovedFile.Type;

/** What starts an upload in parts, and goes on with one that was cut. */
export const NewUpload = Schema.Struct({
  id: Schema.String.pipe(Schema.check(Schema.isPattern(NOTE_ID))),
  name: Schema.String,
  bytes: Schema.Int.pipe(Schema.check(Schema.isGreaterThan(0))),
  /** Of the whole file, in hexadecimal: what the parts must make. */
  sha256: Schema.String.pipe(Schema.check(Schema.isPattern(/^[0-9a-f]{64}$/))),
});

export const Upload = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  bytes: Schema.Int,
  /** Every part has this size but the last, which has the rest. */
  part_bytes: Schema.Int,
  /** The parts still to send, counted from 0; none once it can be completed. */
  missing: Schema.Array(Schema.Int),
});
export type Upload = typeof Upload.Type;

/** `GET /api/files`: an account's files, and what it may still add. */
export const FileList = Schema.Struct({
  /** False without a bucket: nothing can be uploaded. */
  enabled: Schema.Boolean,
  max_bytes: Schema.Int,
  quota_bytes: Schema.Int,
  used_bytes: Schema.Int,
  /** The endings a file's name may have. */
  endings: Schema.Array(Schema.String),
  files: Schema.Array(ListedFile),
  /** Removed for being unused, and kept only so a backup can bring them back. */
  removed: Schema.Array(RemovedFile),
});
export type FileList = typeof FileList.Type;
