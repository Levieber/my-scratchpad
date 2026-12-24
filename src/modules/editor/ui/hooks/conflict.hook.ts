import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";

import { session } from "@/modules/editor/ui/helpers/session";
import {
  type ConflictChoice,
  parseConflicts,
  replaceConflictRaw,
  resolveConflict,
} from "@/shared/diff/conflicts";
import { t } from "@/shared/ui/helpers/lang";

const UNDO_MS = 10_000;

/**
 * Conflict count, active jump target, per-block Raw toggle state, and one-click resolution with
 * an Undo toast for the open note. Conflicts are read directly from `body` so state survives
 * reloads and multi-device opens.
 */
export function useConflictResolution(body: string, noteId: string | undefined) {
  const conflicts = useMemo(() => parseConflicts(body), [body]);
  const [cursor, setCursor] = useState(0);
  const [rawState, setRawState] = useState<{ noteId: string | undefined; indices: Set<number> }>({
    noteId,
    indices: new Set(),
  });
  const rawIndices = rawState.noteId === noteId ? rawState.indices : new Set<number>();
  const count = conflicts.length;
  const activeIndex = count > 0 ? Math.min(cursor, count - 1) : 0;

  const setRaw = useCallback(
    (index: number, open: boolean) => {
      setRawState((prev) => {
        const next = new Set(prev.noteId === noteId ? prev.indices : []);
        if (open) next.add(index);
        else next.delete(index);
        return { noteId, indices: next };
      });
    },
    [noteId],
  );

  const jump = useCallback(
    (delta: -1 | 1) => {
      if (count === 0) return;
      const next = (Math.min(cursor, count - 1) + delta + count) % count;
      setCursor(next);
      const target = document.querySelector(
        `[data-slot="pad-note-sheet"] [data-conflict-index="${next}"]`,
      );
      if (target instanceof HTMLElement)
        target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    },
    [count, cursor],
  );

  const resolve = useCallback(
    (index: number, choice: ConflictChoice) => {
      const previous = body;
      const next = resolveConflict(previous, index, choice);
      if (next === null) return;
      setRawState((prev) => {
        const shifted = new Set<number>();
        if (prev.noteId === noteId) {
          for (const i of prev.indices) {
            if (i < index) shifted.add(i);
            else if (i > index) shifted.add(i - 1);
          }
        }
        return { noteId, indices: shifted };
      });
      session.edit({ body: next });
      toast(t.editor.conflicts.resolved, {
        duration: UNDO_MS,
        action: {
          label: t.common.undo,
          onClick: () => {
            if (session.getSnapshot().current?.id === noteId) session.edit({ body: previous });
          },
        },
      });
    },
    [body, noteId],
  );

  const changeRaw = useCallback(
    (index: number, nextRaw: string) => {
      const next = replaceConflictRaw(body, index, nextRaw);
      if (next !== null) session.edit({ body: next });
    },
    [body],
  );

  return { count, activeIndex, rawIndices, setRaw, jump, resolve, changeRaw };
}
