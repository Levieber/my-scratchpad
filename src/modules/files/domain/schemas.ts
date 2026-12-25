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
  files: Schema.Array(StoredFile),
});
export type FileList = typeof FileList.Type;
