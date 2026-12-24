// A note's version is its `updated_at`: the API sends it as the ETag, and a write sends it back
// in If-Match to be refused (412 noteChanged) if the note changed since.

/**
 * The If-Match header for a version a client holds: an `updated_at` as it reads it (bare) is
 * quoted, as HTTP writes an entity tag; one already a tag (`"…"`, `W/"…"`, `*`) is sent as is.
 */
export const ifMatchHeader = (version: string) =>
  version === "*" || /^(W\/)?".*"$/.test(version) ? version : `"${version}"`;
