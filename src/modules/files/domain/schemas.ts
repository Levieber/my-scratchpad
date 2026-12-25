// A file as the API answers it. The PWA takes only the types, as it doesn't bundle Effect.
import * as Schema from "effect/Schema";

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
