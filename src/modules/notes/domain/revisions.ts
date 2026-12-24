// Shared revision logic: what restoring a past revision writes back to the note, used by every
// client (PWA, `pad`, MCP) so they always restore the exact same fields and keep its page.
import type { FullRevision, NoteInput } from "@/shared/domain/domain";

export type RevisionContent = Required<Pick<NoteInput, "title" | "body" | "tags">>;

/** The content fields of a revision (or note) to restore with `PATCH /api/notes/{id}`. */
export const revisionContent = (
  revision: Pick<FullRevision, "title" | "body" | "tags">,
): RevisionContent => ({
  title: revision.title,
  body: revision.body,
  tags: [...revision.tags],
});
