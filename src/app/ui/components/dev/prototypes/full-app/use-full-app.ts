import { useRef, useState } from "react";
import { toast } from "sonner";

import {
  type ActivityItem,
  INITIAL_ACTIVITY,
} from "@/app/ui/components/dev/prototypes/activity-data";
import {
  INITIAL_ENTRIES,
  type LedgerEntry,
} from "@/app/ui/components/dev/prototypes/finances-data";
import type { PadPreset } from "@/app/ui/components/dev/prototypes/reimagined-pad-parts";
import { INITIAL_PILE, type TornSheet } from "@/app/ui/components/dev/prototypes/waiters-pad-parts";

import {
  type AppCustomization,
  FULL_NOTES,
  type FullNote,
  INITIAL_CUSTOMIZATION,
  INITIAL_SLIPS,
  type ShellRoute,
  type StickySlip,
  type TrashEntry,
} from "./state";

const nextStatus = (st: LedgerEntry["status"]): LedgerEntry["status"] =>
  st === "pending" ? "cleared" : st === "cleared" ? "reconciled" : "pending";

export function useFullAppState() {
  const seq = useRef(1);
  const [workspaceId, setWorkspaceId] = useState("personal");
  const [route, setRoute] = useState<ShellRoute>({ page: "desk" });
  const [backRoute, setBackRoute] = useState<ShellRoute>({ page: "desk" });
  const [custom, setCustom] = useState<AppCustomization>(INITIAL_CUSTOMIZATION);
  const [notes, setNotes] = useState<FullNote[]>(() => [...FULL_NOTES]);
  const [slips, setSlips] = useState<StickySlip[]>(() => [...INITIAL_SLIPS]);
  const [pile, setPile] = useState<TornSheet[]>(() => [...INITIAL_PILE]);
  const [ledger, setLedger] = useState<LedgerEntry[]>(() => [...INITIAL_ENTRIES]);
  const [activity, setActivity] = useState<ActivityItem[]>(() => [...INITIAL_ACTIVITY]);
  const [trash, setTrash] = useState<TrashEntry[]>([]);
  const [quickPadOpen, setQuickPadOpen] = useState(false);
  const [pinRail, setPinRail] = useState(false);

  const go = (next: ShellRoute) => {
    if (next.page === "editor" && route.page !== "editor") setBackRoute(route);
    setPinRail(false);
    setRoute(next);
  };

  const logEvent = (space: string, summary: string, target: string, line: string) =>
    setActivity((prev) => [
      {
        id: `act-${seq.current++}`,
        actorKind: "human",
        actorLabel: "You",
        client: "pwa",
        when: "Just now",
        space,
        summary,
        reviewed: true,
        changes: [{ target, action: "created", added: [line], removed: [] }],
      },
      ...prev,
    ]);

  const createNote = (space: FullNote["space"] = "Autumn Release", title = "", body = "") => {
    const id = `n-new-${seq.current++}`;
    setNotes((prev) => [
      {
        id,
        parentId: null,
        title,
        body,
        space,
        tone: space === "Money" ? "sage" : space === "Household" ? "amber" : "terracotta",
        status: "todo",
        tags: ["draft"],
        author: "You",
        updated: "Just now",
        ageGroup: "Today",
        props: {},
        backlinks: [],
      },
      ...prev,
    ]);
    go({ page: "editor", noteId: id });
  };

  const handleCapture = (preset: PadPreset, text: string, amountText = "-42.50") => {
    if (preset.mode === "pile") {
      setPile((p) => [
        { id: `sh-${seq.current++}`, text, tornAt: "Just now", hintTag: preset.tags[0] ?? "jot" },
        ...p,
      ]);
      toast.success("Torn off to pile");
    } else if (preset.mode === "append") {
      setNotes((p) =>
        p.map((n) =>
          n.id === "n-log"
            ? { ...n, body: `Now [You] — ${text}\n${n.body}`, updated: "Just now" }
            : n,
        ),
      );
      logEvent("Autumn Release", "Appended to Log: Autumn Release", "Log: Autumn Release", text);
      toast.success("Appended to Log: Autumn Release");
    } else if (preset.mode === "expense") {
      const amount = Number.parseFloat(amountText.replace(",", ".")) || -42.5;
      setLedger((p) => [
        {
          id: `f-${seq.current++}`,
          date: "2027-05-11",
          what: text,
          category: "food",
          account: "checking",
          currency: "BRL",
          amount,
          status: "pending",
          author: "You",
        },
        ...p,
      ]);
      logEvent("Money", `Recorded ${text} (${amount})`, text, `amount:brl${amount}`);
      toast.success(`Recorded “${text}” in Money`);
    } else {
      createNote("Autumn Release", text.slice(0, 60), text);
    }
  };

  const deleteNote = (id: string) => {
    const doomed = notes.find((n) => n.id === id);
    if (!doomed) return;
    setNotes((p) => p.filter((n) => n.id !== id));
    setTrash((p) => [
      {
        id: doomed.id,
        kind: "note",
        title: doomed.title || "Untitled",
        space: doomed.space,
        deletedAt: "Just now",
      },
      ...p,
    ]);
    toast("Moved note to Trash");
    go(backRoute);
  };

  const fileSheet = (sheet: TornSheet, where: string) => {
    setPile((p) => p.filter((s) => s.id !== sheet.id));
    if (where === "Pins")
      setSlips((p) => [{ id: `sl-${seq.current++}`, text: sheet.text, tone: "amber" }, ...p]);
    else if (where.startsWith("Log:"))
      setNotes((p) =>
        p.map((n) =>
          n.id === "n-log" ? { ...n, body: `Now [You] — ${sheet.text}\n${n.body}` } : n,
        ),
      );
    else createNote(where as FullNote["space"], sheet.text.slice(0, 56), sheet.text);
    toast.success(`Filed into “${where}”`);
  };

  const restoreTrash = (id: string) => {
    const found = trash.find((t) => t.id === id);
    setTrash((p) => p.filter((t) => t.id !== id));
    if (found?.kind === "sheet")
      setPile((p) => [{ id: found.id, text: found.title, tornAt: "Restored" }, ...p]);
    else if (found)
      createNote(
        (found.space as FullNote["space"] | undefined) ?? "Autumn Release",
        found.title,
        "Restored from Trash.",
      );
    toast.success("Restored from Trash");
  };

  const addLedger = (e: Omit<LedgerEntry, "id">) => {
    setLedger((p) => [{ ...e, id: `f-${seq.current++}` }, ...p]);
    logEvent("Money", `Recorded ${e.what}`, e.what, `amount:${e.amount}`);
    toast.success(`Recorded “${e.what}”`);
  };

  const advanceLedger = (id: string) =>
    setLedger((p) => p.map((e) => (e.id === id ? { ...e, status: nextStatus(e.status) } : e)));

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
    setNotes,
    slips,
    setSlips,
    pile,
    setPile,
    ledger,
    activity,
    setActivity,
    trash,
    setTrash,
    quickPadOpen,
    setQuickPadOpen,
    pinRail,
    setPinRail,
    createNote,
    handleCapture,
    deleteNote,
    fileSheet,
    restoreTrash,
    addLedger,
    advanceLedger,
  };
}
