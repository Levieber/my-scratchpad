import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  type AppCustomization,
  FULL_NOTES,
  type FullNote,
  INITIAL_CUSTOMIZATION,
  type OpenTab,
  type ShellRoute,
} from "./state";
import {
  closeInTabs,
  INITIAL_TABS,
  makeNote,
  openInTabs,
  promoteInTabs,
  toneOf,
} from "./tabs-state";
import { useWorkspaceStreams } from "./use-workspace-streams";

export function useFullAppState() {
  const seq = useRef(1);
  const [workspaceId, setWorkspaceId] = useState("personal");
  const [route, setRoute] = useState<ShellRoute>({ page: "desk" });
  const [backRoute, setBackRoute] = useState<ShellRoute>({ page: "desk" });
  const [custom, setCustom] = useState<AppCustomization>(INITIAL_CUSTOMIZATION);
  const [notes, setNotes] = useState<FullNote[]>(() => [...FULL_NOTES]);
  const [tempNotes, setTempNotes] = useState<FullNote[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>(() => [...INITIAL_TABS]);
  const [sharedIds, setSharedIds] = useState<string[]>(["n-plan", "n-finances"]);
  const [quickJotOpen, setQuickJotOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const inText = (e.target as HTMLElement | null)?.tagName === "TEXTAREA";
      if ((key === "k" && !inText) || key === "j") {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (next: ShellRoute) => {
    if (next.page === "editor" && route.page !== "editor") setBackRoute(route);
    setRoute(next);
  };
  const openNote = (id: string, keep = false) => {
    setTabs((p) => openInTabs(p, id, keep));
    go({ page: "editor", noteId: id });
  };
  const promoteTab = (id: string) => setTabs((p) => promoteInTabs(p, id));

  const createTempNote = (space: FullNote["space"] = "Autumn Release", title = "", body = "") => {
    const id = `temp-${seq.current++}`;
    setTempNotes((p) => [makeNote(id, space, title, body, true), ...p]);
    setTabs((p) => [...p, { id, preview: false, temporary: true }]);
    go({ page: "editor", noteId: id });
  };

  const streams = useWorkspaceStreams({ seq, setNotes, createTempNote, openNote });

  const saveTempNote = (id: string, space?: FullNote["space"]) => {
    const draft = tempNotes.find((n) => n.id === id);
    if (!draft) return;
    const chosen = space ?? draft.space;
    const saved: FullNote = {
      ...draft,
      space: chosen,
      tone: toneOf(chosen),
      title: draft.title.trim() || "Untitled note",
      updated: "Just now",
      temporary: false,
    };
    setTempNotes((p) => p.filter((n) => n.id !== id));
    setNotes((p) => [saved, ...p]);
    setTabs((p) => p.map((t) => (t.id === id ? { ...t, preview: false, temporary: false } : t)));
    streams.log(chosen, `Saved “${saved.title}”`, saved.title, saved.body.slice(0, 80));
    toast.success(`Saved to ${chosen}`);
  };

  const closeTab = (id: string) => {
    setTempNotes((p) => p.filter((n) => n.id !== id));
    const { nextTabs, nextActiveId } = closeInTabs(tabs, id);
    setTabs(nextTabs);
    if (route.page === "editor" && route.noteId === id) {
      setRoute(nextActiveId ? { page: "editor", noteId: nextActiveId } : backRoute);
    }
  };
  const discardTempNote = (id: string) => {
    closeTab(id);
    toast("Discarded temporary note");
  };
  const updateNote = (id: string, patch: Partial<FullNote>) => {
    promoteTab(id);
    const updater = (p: FullNote[]) => p.map((n) => (n.id === id ? { ...n, ...patch } : n));
    if (tempNotes.some((n) => n.id === id)) setTempNotes(updater);
    else setNotes(updater);
  };
  const deleteNote = (id: string) => {
    if (tempNotes.some((n) => n.id === id)) return discardTempNote(id);
    const doomed = notes.find((n) => n.id === id);
    if (!doomed) return;
    setNotes((p) => p.filter((n) => n.id !== id));
    setSharedIds((p) => p.filter((x) => x !== id));
    streams.setTrash((p) => [
      {
        id: doomed.id,
        kind: "note",
        title: doomed.title || "Untitled",
        space: doomed.space,
        deletedAt: "Just now",
      },
      ...p,
    ]);
    closeTab(id);
    toast("Moved note to Trash");
  };

  return {
    seq,
    workspaceId,
    setWorkspaceId,
    route,
    setRoute,
    backRoute,
    go,
    custom,
    setCustom,
    notes,
    allNotes: [...tempNotes, ...notes],
    tabs,
    openNote,
    promoteTab,
    closeTab,
    closeOtherTabs: (id: string) => setTabs((p) => p.filter((t) => t.id === id)),
    closeAllTabs: () => {
      setTempNotes([]);
      setTabs([]);
      if (route.page === "editor") setRoute(backRoute);
    },
    sharedIds,
    toggleShare: (id: string) =>
      setSharedIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [id, ...p])),
    quickJotOpen,
    setQuickJotOpen,
    commandOpen,
    setCommandOpen,
    createTempNote,
    saveTempNote,
    discardTempNote,
    updateNote,
    deleteNote,
    ...streams,
  };
}
