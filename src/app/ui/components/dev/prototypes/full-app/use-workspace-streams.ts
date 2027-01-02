import { type Dispatch, type RefObject, type SetStateAction, useState } from "react";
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

import type { FullNote, StickySlip, TrashEntry } from "./state";
import { INITIAL_SLIPS } from "./state";
import { makeActivity, makeNote, nextLedgerStatus } from "./tabs-state";

export function useWorkspaceStreams({
  seq,
  setNotes,
  createTempNote,
  openNote,
}: {
  seq: RefObject<number>;
  setNotes: Dispatch<SetStateAction<FullNote[]>>;
  createTempNote: (space: FullNote["space"], title: string, body: string) => void;
  openNote: (id: string, keep?: boolean) => void;
}) {
  const [slips, setSlips] = useState<StickySlip[]>(() => [...INITIAL_SLIPS]);
  const [pile, setPile] = useState<TornSheet[]>(() => [...INITIAL_PILE]);
  const [ledger, setLedger] = useState<LedgerEntry[]>(() => [...INITIAL_ENTRIES]);
  const [activity, setActivity] = useState<ActivityItem[]>(() => [...INITIAL_ACTIVITY]);
  const [trash, setTrash] = useState<TrashEntry[]>([]);

  const log = (space: string, summary: string, target: string, line: string) =>
    setActivity((p) => [makeActivity(`act-${seq.current++}`, space, summary, target, line), ...p]);

  const handleCapture = (preset: PadPreset, text: string, amountText = "-42.50") => {
    if (preset.mode === "pile") {
      setPile((p) => [
        { id: `sh-${seq.current++}`, text, tornAt: "Just now", hintTag: preset.tags[0] ?? "jot" },
        ...p,
      ]);
      toast.success("Added to Quick jot");
    } else if (preset.mode === "append") {
      setNotes((p) =>
        p.map((n) =>
          n.id === "n-log"
            ? { ...n, body: `Now [You] — ${text}\n${n.body}`, updated: "Just now" }
            : n,
        ),
      );
      log("Autumn Release", "Appended to Log: Autumn Release", "Log: Autumn Release", text);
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
      log("Money", `Recorded ${text} (${amount})`, text, `amount:brl${amount}`);
      toast.success(`Recorded “${text}” in Money`);
    } else createTempNote("Autumn Release", text.slice(0, 60), text);
  };

  const fileSheet = (sheet: TornSheet, where: string) => {
    setPile((p) => p.filter((s) => s.id !== sheet.id));
    if (where === "Pins") {
      setSlips((p) => [{ id: `sl-${seq.current++}`, text: sheet.text, tone: "amber" }, ...p]);
    } else if (where.startsWith("Log:")) {
      setNotes((p) =>
        p.map((n) =>
          n.id === "n-log" ? { ...n, body: `Now [You] — ${sheet.text}\n${n.body}` } : n,
        ),
      );
    } else createTempNote(where as FullNote["space"], sheet.text.slice(0, 56), sheet.text);
    toast.success(`Filed into “${where}”`);
  };

  const restoreTrash = (id: string) => {
    const found = trash.find((t) => t.id === id);
    setTrash((p) => p.filter((t) => t.id !== id));
    if (found?.kind === "sheet") {
      setPile((p) => [{ id: found.id, text: found.title, tornAt: "Restored" }, ...p]);
    } else if (found) {
      const sp = (found.space as FullNote["space"] | undefined) ?? "Autumn Release";
      const restored = makeNote(found.id, sp, found.title, "Restored from Trash.");
      setNotes((p) => [restored, ...p]);
      openNote(restored.id, true);
    }
    toast.success("Restored from Trash");
  };

  const addLedger = (e: Omit<LedgerEntry, "id">) => {
    setLedger((p) => [{ ...e, id: `f-${seq.current++}` }, ...p]);
    log("Money", `Recorded ${e.what}`, e.what, `amount:${e.amount}`);
    toast.success(`Recorded “${e.what}”`);
  };

  return {
    slips,
    setSlips,
    pile,
    ledger,
    activity,
    setActivity,
    trash,
    setTrash,
    log,
    handleCapture,
    fileSheet,
    restoreTrash,
    addLedger,
    advanceLedger: (id: string) =>
      setLedger((p) =>
        p.map((e) => (e.id === id ? { ...e, status: nextLedgerStatus(e.status) } : e)),
      ),
    trashSheet: (sheet: TornSheet) => {
      setPile((p) => p.filter((x) => x.id !== sheet.id));
      setTrash((p) => [
        { id: sheet.id, kind: "sheet", title: sheet.text.slice(0, 60), deletedAt: "Just now" },
        ...p,
      ]);
    },
    quickDeskCapture: (mode: "jot" | "log" | "money", text: string) =>
      handleCapture(
        {
          id: "desk",
          name: mode,
          mode: mode === "jot" ? "pile" : mode === "log" ? "append" : "expense",
          target: mode,
          tags: [mode],
          placeholder: "",
          quickAccess: true,
        },
        text,
      ),
  };
}
