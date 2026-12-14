// What the parts of an import's `failed` are (shared/archive.ts), apart from it so the PWA can
// word them without loading Effect.
import { MAX_PINS } from "./pins";

/** `parent` is a note's place under its page. */
export const IMPORT_PARTS = ["note", "view", "pin", "activity", "parent"] as const;
export type ImportPart = (typeof IMPORT_PARTS)[number];

/** What an import says of a pin in other words than its code's own, and no more than the code does. */
export const PIN_FAILURES = {
  noteNotFound: "No note with this id",
  pinLimit: `At most ${MAX_PINS} notes can be pinned`,
} as const;
