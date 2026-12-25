// Note ids. Shared because the PWA mints them too: a note written offline needs its final id before
// the server has seen it, so later edits and a retried create all refer to the same note.

/**
 * What the API accepts as a client-chosen id: URL-safe and long enough not to collide by accident.
 * Here rather than beside the NoteId schema (shared/domain/domain.ts), so the PWA can test an id without
 * bundling Effect's Schema.
 */
export const NOTE_ID = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * A UUIDv7 (RFC 9562): it sorts by when it was made, and its 74 random bits don't repeat, however
 * many are made at once. Made by hand because the PWA needs it too, where `crypto.randomUUID` is
 * version 4 and missing from a page served over http.
 */
export const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const now = Date.now();
  for (let i = 0; i < 6; i++) bytes[i] = Math.floor(now / 2 ** (40 - 8 * i)) % 256;
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
};

/**
 * A share link's token (`/s#<token>`): 32 random bytes in base64url, minted by the server. Checked
 * before any lookup, so an address that can't be one is refused without touching the database.
 */
export const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
