// Notes once had a kind, `note` or `reference`; #25 retired it. A reference is now a note tagged
// `reference`, found by `#reference` like any other tag. What still says `kind` is read as that
// tag here, once for every place it can come from: an older client's request, a `kind:` already
// written in a saved view, a link or a pad-view block (note bodies are never rewritten), an
// archive, and the revisions from before.
import { editTags } from "./tags";

export const REFERENCE_TAG = "reference";

/** What the tag says about a note, for people and agents deciding whether to add it. */
export const REFERENCE_MEANING =
  "Reusable rules to check work against, never done: best practices, principles, checklists.";

/** A reference is never done, so its checkboxes are items to check against, not progress. */
export const isReference = (tags: readonly string[]) => tags.includes(REFERENCE_TAG);

/** The kinds that were. Anything else was never a kind, and is refused or ignored. */
export const LEGACY_KINDS = ["note", "reference"] as const;

export type LegacyKind = (typeof LEGACY_KINDS)[number];

export const isLegacyKind = (value: unknown): value is LegacyKind =>
  typeof value === "string" && (LEGACY_KINDS as readonly string[]).includes(value);

/** `tags` as a request's `kind` asks: a reference carries the tag, a note doesn't. */
export const tagsForKind = (tags: readonly string[], kind: LegacyKind): string[] =>
  kind === "reference"
    ? editTags(tags, { add: [REFERENCE_TAG] })
    : editTags(tags, { remove: [REFERENCE_TAG] });

/**
 * Stored `tags` with the `kind` stored beside them (a revision from before, an archive), which
 * only ever adds the tag: a `note` there says nothing about the tags written with it.
 */
export const withStoredKind = (tags: readonly string[], kind: unknown): string[] =>
  kind === REFERENCE_TAG ? editTags(tags, { add: [REFERENCE_TAG] }) : [...tags];

/** The kind an older reader expects for these tags: the export writes it, the database keeps it. */
export const kindOf = (tags: readonly string[]): LegacyKind =>
  isReference(tags) ? "reference" : "note";

/**
 * Whether a `kind:` in a search asks for the tag (`kind:reference`, `-kind:note`) or against it
 * (`kind:note`, `-kind:reference`); null for a kind that never was, which asks for nothing.
 */
export function kindNeedsTag(kind: string, excluded: boolean): boolean | null {
  if (!isLegacyKind(kind)) return null;
  return (kind === "reference") !== excluded;
}
