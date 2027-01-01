import type { Note } from "@/app/ui/helpers/api";
// What the outbox means for what the app shows: notes as they will be once it is sent.
import { noteProgress } from "@/modules/notes/domain/checklist";
import { deriveTitle } from "@/modules/notes/domain/title";
import type { Fields, Pending } from "@/modules/offline/ui/helpers/outbox";
import type { Outcome } from "@/modules/offline/ui/helpers/sync";

/** A note known only to this device so far, as the list and editor show it. */
export function localNote(id: string, fields: Fields): Note {
  const now = new Date().toISOString();
  return {
    id,
    ...fields,
    title: fields.title.trim() || deriveTitle(fields.body),
    author: "human",
    client: "pwa",
    caller: null,
    model: null,
    created_at: now,
    updated_at: now,
    progress: noteProgress(fields),
    parent_id: fields.parent_id ?? null,
    subpages: 0,
    // The server says once it has the note: its Space is its pages'.
    space_id: null,
  };
}

/**
 * The list as it will be once the outbox is sent: pending edits applied, pending deletes gone,
 * and (`withNew`) notes the server doesn't list yet on top: made here, or back from the trash.
 */
export function withPending(notes: Note[], pending: readonly Pending[], withNew: boolean): Note[] {
  const byId = new Map(pending.map((p) => [p.id, p]));
  const shown = notes
    .filter((n) => byId.get(n.id)?.op !== "delete")
    .map((n) => {
      const p = byId.get(n.id);
      if (p?.op !== "save") return n;
      const parent_id = p.fields.parent_id === undefined ? n.parent_id : p.fields.parent_id;
      return { ...localNote(n.id, p.fields), ...pick(n), parent_id };
    });
  if (!withNew) return shown;
  const known = new Set(notes.map((n) => n.id));
  const fresh = pending.flatMap((p) =>
    p.op === "save" && (!p.base || p.back) && !known.has(p.id) ? [localNote(p.id, p.fields)] : [],
  );
  return [...fresh.toReversed(), ...shown];
}

// What a pending edit doesn't change about a listed note.
const pick = ({ author, created_at, updated_at, subpages, space_id }: Note) => ({
  author,
  created_at,
  updated_at,
  subpages,
  space_id,
});

/**
 * A list as the server has it once `outcome` landed: the saved note in place of the listed one
 * (on top when it is new and `withNew`), a deleted one gone unless it was left alone. The outbox forgets an entry the
 * moment the server accepts it, so without this the list would show the note as it was until the
 * next refresh arrives.
 */
export function withSettled(notes: Note[], { sent, note }: Outcome, withNew: boolean): Note[] {
  if (!note) return sent.op === "delete" ? notes.filter((n) => n.id !== sent.id) : notes;
  const cleaned = note.id !== sent.id ? notes.filter((n) => n.id !== sent.id) : notes;
  const at = cleaned.findIndex((n) => n.id === note.id);
  // A list read after someone wrote it again is newer than this write.
  if (at >= 0) return cleaned[at]!.updated_at > note.updated_at ? cleaned : cleaned.with(at, note);
  const isNew = sent.op === "save" && (!sent.base || sent.back || note.id !== sent.id);
  return withNew && isNew ? [note, ...cleaned] : cleaned;
}

/** Whether `note` is under `parent` (a page's id, or `none` for the top). */
export const isUnder = (note: Note, parent: string) => (note.parent_id ?? "none") === parent;

/**
 * The notes under `parent` as they will be once the outbox is sent: a note made here under it
 * included, one moved away gone.
 */
export const pendingUnder = (notes: Note[], pending: readonly Pending[], parent: string) =>
  withPending(notes, pending, true).filter((n) => isUnder(n, parent));

/** The notes under `parent` once `outcome` landed: a note created or moved there in, one moved away out. */
export function withSettledUnder(notes: Note[], parent: string, outcome: Outcome): Note[] {
  const after = withSettled(notes, outcome, false);
  const { note } = outcome;
  if (!note || after.some((n) => n.id === note.id && n.updated_at > note.updated_at)) return after;
  const listed = after.some((n) => n.id === note.id);
  if (isUnder(note, parent)) return listed ? after : [note, ...after];
  return listed ? after.filter((n) => n.id !== note.id) : after;
}
