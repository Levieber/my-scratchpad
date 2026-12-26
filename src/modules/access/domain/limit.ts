// What a limited credential reaches: a permission says what kind of data it uses, a limit says
// which notes.
import type { Scope } from "./scopes";

/** Only the notes that carry this tag, a property's too (`status:published`). */
export type TokenLimit = { tag: string };

/** The only scopes a limited credential holds, whatever it was made with: it reads. */
export const LIMITED_SCOPES: readonly Scope[] = ["notes:read:self", "files:read:self"];
