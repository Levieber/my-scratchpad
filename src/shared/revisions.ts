// Shared revision logic: what restoring a past revision writes back to the note, used by every
// client (PWA, `pad`, MCP) so they always restore the exact same fields and keep its page.
import type { FullRevision, NoteInput } from "./domain";

export type RevisionContent = Required<Pick<NoteInput, "title" | "body" | "tags" | "kind">>;

/** The content fields of a revision (or note) to restore with `PATCH /api/notes/{id}`. */
export const revisionContent = (
  revision: Pick<FullRevision, "title" | "body" | "tags" | "kind">,
): RevisionContent => ({
  title: revision.title,
  body: revision.body,
  tags: [...revision.tags],
  kind: revision.kind,
});
