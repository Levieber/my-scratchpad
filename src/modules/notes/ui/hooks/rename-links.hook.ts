import { useEffect, useState } from "react";
import { toast } from "sonner";

import { api, unlessGone } from "@/app/ui/helpers/api";
import { handle } from "@/app/ui/helpers/failures";
import { keys, queryClient } from "@/app/ui/helpers/queries";
import { refetchNotes } from "@/app/ui/helpers/refetch-notes";
import { session } from "@/modules/editor/ui/helpers/session";
import { useEditor } from "@/modules/editor/ui/hooks/editor.hook";
import { sameTitle } from "@/modules/notes/domain/links";
import { nextPendingRename, type PendingRename } from "@/modules/notes/ui/helpers/rename-links";
import { syncer } from "@/modules/offline/ui/helpers/storage";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { t } from "@/shared/ui/helpers/lang";
import { Store } from "@/shared/ui/helpers/store";
import { useStore } from "@/shared/ui/hooks/store.hook";

export type RenamePrompt = PendingRename & { count: number };

const promptStore = new Store<RenamePrompt | null>(null);
let tracked: PendingRename | null = null;
let generation = 0;

function clearPrompt() {
  tracked = null;
  generation++;
  promptStore.set(null);
}

// Listens to every settled save on the browser's one syncer: when a saved note's title changed,
// asks the server how many live notes would have their [[Old title]] links rewritten.
syncer.onSettled(({ sent, note }) => {
  if (sent.op !== "save" || !sent.base || !note) return;
  const next = nextPendingRename(tracked, {
    noteId: note.id,
    oldTitle: sent.base.title,
    newTitle: note.title,
  });
  if (!next) {
    clearPrompt();
    return;
  }
  tracked = next;
  const gen = ++generation;
  void unlessGone(api.previewRenameLinks(next.noteId, next.from), [])
    .then((notes) => {
      if (gen !== generation || tracked?.noteId !== next.noteId || tracked.from !== next.from)
        return;
      if (notes.length > 0) promptStore.set({ ...next, count: notes.length });
      else {
        // Nothing links to `from`: stop anchoring to it so a later rename from the new title works.
        tracked = null;
        promptStore.set(null);
      }
    })
    .catch(() => {
      // Offline or transient failure: skip showing the prompt quietly.
    });
});

/**
 * The editor's "N notes link to \"Old title\". Update links" prompt for the currently open note,
 * cleared when leaving the note or opening History.
 */
export function useRenameLinksPrompt() {
  const { open, current, showHistory } = useEditor();
  const online = useOnline();
  const prompt = useStore(promptStore);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || showHistory || (tracked && current?.id !== tracked.noteId)) clearPrompt();
  }, [open, current?.id, showHistory]);

  const active = current && prompt && prompt.noteId === current.id ? prompt : null;

  const accept = async () => {
    if (!active || !current || busy) return;
    setBusy(true);
    try {
      // Flush any title keystrokes typed since the last autosave so links update to the title on screen.
      await session.save();
      const fresh = session.getSnapshot().current;
      if (!fresh || fresh.id !== active.noteId || sameTitle(fresh.title, active.from)) {
        clearPrompt();
        return;
      }
      const changed = await api.renameLinks(active.noteId, active.from, fresh.updated_at);
      clearPrompt();
      await Promise.all([
        refetchNotes(),
        queryClient.invalidateQueries({ queryKey: keys.backlinks(active.noteId) }),
        ...changed.map((n) => queryClient.invalidateQueries({ queryKey: keys.revisions(n.id) })),
      ]);
      toast.success(t.editor.updatedLinks(changed.length));
    } catch (e) {
      handle(e);
    } finally {
      setBusy(false);
    }
  };

  return { prompt: active, online, busy, accept, dismiss: clearPrompt };
}
