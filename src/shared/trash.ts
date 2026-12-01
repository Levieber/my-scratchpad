// The trash ("Recently deleted"): where a deleted note or view waits before it goes for good.
import type { Note, View } from "./domain";

/** How long something stays in the trash before it is deleted for good. */
export const TRASH_DAYS = 30;

/** When something deleted at `deletedAt` goes for good. */
export const purgeAt = (deletedAt: string) =>
  new Date(Date.parse(deletedAt) + TRASH_DAYS * 24 * 60 * 60 * 1000).toISOString();

type InTrash = { deleted_at: string; purge_at: string };

/** A note in the trash, as the trash lists it: enough to recognise it, not its body. */
export type TrashedNote = Pick<Note, "id" | "title" | "kind" | "tags" | "updated_at"> & InTrash;

export type TrashedView = View & InTrash;

/** `GET /api/trash`: what is in it, the latest deleted first. */
export type Trash = { days: number; notes: TrashedNote[]; views: TrashedView[] };
