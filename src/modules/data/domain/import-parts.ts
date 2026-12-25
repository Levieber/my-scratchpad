// What the parts of an import's `failed` are (data/domain/archive.ts), apart from it so the PWA can
// word them without loading Effect.
/** `parent` is a note's place under its page. */
export const IMPORT_PARTS = ["note", "view", "pin", "activity", "file", "parent"] as const;
export type ImportPart = (typeof IMPORT_PARTS)[number];
