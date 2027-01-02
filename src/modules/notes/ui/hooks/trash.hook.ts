import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";

import { api, isApiError, type Note, type Trash } from "@/app/ui/helpers/api";
import { done, handle, thenRead } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import { refetchNotes } from "@/app/ui/helpers/refetch-notes";
import { stillHere } from "@/app/ui/hooks/route.hook";
import { session } from "@/modules/editor/ui/helpers/session";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { outbox, syncer } from "@/modules/offline/ui/helpers/storage";
import { t } from "@/shared/ui/helpers/lang";

/** How long a delete offers Undo; Trash (/trash) keeps it for 30 days after. */
const UNDO_MS = 10_000;
const UNDOING = "undoing";

/** The trash: polled, as an agent or the CLI may delete or restore too. */
export const useTrash = () =>
  useQuery({ queryKey: keys.trash, queryFn: api.trash, refetchInterval: POLL_MS }).data;

/** How many notes and views are in Trash; undefined while the first read is in flight. */
export function useTrashCount() {
  const trash = useTrash();
  return trash ? trash.notes.length + trash.views.length : undefined;
}

/**
 * Who deleted each item in Trash, keyed by `${kind}:${id}`, from the existing activity log.
 * Entries arrive newest first, so the first matching delete entry for a target is its author.
 */
export function useTrashAuthors(enabled: boolean): ReadonlyMap<string, string> {
  const { data } = useQuery({
    queryKey: keys.activity,
    queryFn: () => api.activity({ limit: 200 }),
    enabled,
    refetchInterval: POLL_MS,
  });
  return useMemo(() => {
    const authors = new Map<string, string>();
    for (const entry of data ?? []) {
      const kind =
        entry.action === "note.delete" ? "note" : entry.action === "view.delete" ? "view" : null;
      if (!kind) continue;
      const key = `${kind}:${entry.target}`;
      if (!authors.has(key)) authors.set(key, entry.author);
    }
    return authors;
  }, [data]);
}

/**
 * A toast saying what was deleted, with Undo for a few seconds. `undo` runs once the delete has
 * reached the server (`deleted`), since only then is there something to restore. It is given
 * `stillHere` as of the press, for what it opens at the end.
 */
export function offerUndo(
  message: string,
  deleted: Promise<unknown>,
  undo: (here: () => boolean) => Promise<unknown>,
  id?: string,
) {
  // A delete that failed was already reported where it was made; Undo then has nothing to undo.
  deleted.catch(() => {});
  toast(message, {
    ...(id && { id }),
    duration: UNDO_MS,
    action: {
      label: t.common.undo,
      // Undo is a request like any other, and its toast is gone once pressed: another says it waits.
      onClick: () => {
        const here = stillHere();
        toast.loading(t.common.undoing, { id: UNDOING });
        void deleted
          .then(() => undo(here))
          .then(() => refetchNotes())
          .catch(handle)
          .finally(() => toast.dismiss(UNDOING));
      },
    },
  });
}

const deletedToast = (id: string) => `deleted-${id}`;

/** After the person confirmed a note's delete (delete-dialog.tsx): it goes, with Undo offered. */
export function deleteNote(note: Note) {
  session.remove(note);
  const undo = async (here: () => boolean) => {
    outbox.undelete(note);
    // Deleted for good meanwhile, it comes back as a note of its own.
    let { id } = note;
    const off = syncer.onSettled((outcome) => {
      if (outcome.sent.id === note.id && outcome.note) ({ id } = outcome.note);
    });
    await session.sync().finally(off);
    if (here()) void openNote(id);
  };
  const said = t.notes.deleted(note.title || t.common.untitled);
  offerUndo(said, session.sync(), undo, deletedToast(note.id));
}

// Takes the place of "Deleted", and stays: made offline, the delete may be long past by now.
syncer.onSettled(({ sent, note }) => {
  if (sent.op !== "delete" || !note) return;
  toast.warning(t.notes.notDeleted(note.title || t.common.untitled), {
    id: deletedToast(sent.id),
    duration: Infinity,
    closeButton: true,
    action: { label: t.agents.openNote, onClick: () => void openNote(note.id) },
  });
});

/** What the trash is doing: one item, or everything. */
export type TrashWork =
  | { op: "restore" | "purge"; kind: "note" | "view"; id: string; name: string }
  | { op: "empty"; trash: Trash };

/** Whether `work` is `op` of the item `kind:id`. */
export const isWorking = (work: TrashWork | undefined, op: "restore" | "purge", id: string) =>
  work !== undefined && work.op === op && "id" in work && work.id === id;

const act = async (work: TrashWork) => {
  if (work.op === "empty") {
    const { trash } = work;
    const results = await Promise.allSettled([
      ...trash.notes.map((n) => api.purge(n.id)),
      ...trash.views.map((v) => api.purgeView(v.id)),
    ]);
    const failure = results.find(
      (r): r is PromiseRejectedResult =>
        r.status === "rejected" &&
        !(isApiError(r.reason, "noteNotFound") || isApiError(r.reason, "viewNotFound")),
    );
    if (failure) throw failure.reason;
    return;
  }
  const note = work.kind === "note";
  if (work.op === "restore") await (note ? api.restore(work.id) : api.restoreView(work.id));
  else await (note ? api.purge(work.id) : api.purgeView(work.id));
};

/** Restoring and ending what is in the trash: never optimistic, the server decides. */
export function useTrashActions() {
  const { mutate, isPending, variables } = useMutation({
    mutationFn: act,
    onSuccess: (_, work) =>
      done(
        work.op === "empty"
          ? t.trash.emptied(work.trash.notes.length + work.trash.views.length)
          : work.op === "restore"
            ? t.trash.restored(work.name)
            : t.trash.deletedForever(work.name),
      ),
    onError: handle,
    onSettled: thenRead(
      () => refetchNotes(),
      (work: TrashWork) => {
        // Only a restore is told from the list: a purge leaves it the same way a restore elsewhere does.
        if (work.op !== "restore") return undefined;
        const inTrash = queryClient.getQueryData<Trash>(keys.trash);
        if (!inTrash) return undefined;
        const there = [...inTrash.notes, ...inTrash.views].some((x) => x.id === work.id);
        return there ? false : t.trash.restored(work.name);
      },
    ),
  });
  const work = isPending ? variables : undefined;
  return {
    busy: isPending,
    /** What is being sent, so the one button that sent it can say so. */
    work,
    // A second click while one is on its way sends nothing.
    run: (next: TrashWork) => {
      if (!isPending) mutate(next);
    },
  };
}
