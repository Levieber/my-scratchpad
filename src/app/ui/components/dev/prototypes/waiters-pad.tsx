import { ScissorsIcon, Undo2Icon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/shared/ui/components/content/badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Select } from "@/shared/ui/components/controls/select";
import { Textarea } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";

import type { PrototypeProps } from "./starter";
import {
  INITIAL_PILE,
  LOG_NOTES,
  PAD_SPACES,
  TornPileSection,
  type TornSheet,
} from "./waiters-pad-parts";

type Destination = "pile" | "log" | "money";

export function WaitersPadPrototype({ bare = false, state = "full" }: PrototypeProps) {
  const isEmpty = state === "empty";
  const seq = useRef(1);
  const [draft, setDraft] = useState("");
  const [destination, setDestination] = useState<Destination>("pile");
  const [logTarget, setLogTarget] = useState<string>(LOG_NOTES[0]);
  const [pile, setPile] = useState<TornSheet[]>(isEmpty ? [] : INITIAL_PILE);
  const [fileSpace, setFileSpace] = useState<string>(PAD_SPACES[0]);
  const [sheetNo, setSheetNo] = useState(isEmpty ? 1 : 5);
  const [appendedCount, setAppendedCount] = useState(0);
  const [lastTrashed, setLastTrashed] = useState<TornSheet | null>(null);

  const tearOff = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    setSheetNo((n) => n + 1);
    if (destination === "log") {
      setAppendedCount((n) => n + 1);
      toast.success(`Appended to “${logTarget}” — sheet #${sheetNo + 1} ready`);
      return;
    }
    if (destination === "money") {
      toast.success(`Logged draft into Money — sheet #${sheetNo + 1} ready`);
      return;
    }
    const next: TornSheet = {
      id: `sh-${seq.current++}`,
      text,
      tornAt: "Just now",
      hintTag: text.includes("R$") ? "money" : "jot",
    };
    setPile((prev) => [next, ...prev]);
    toast.success(`Torn off to pile — sheet #${sheetNo + 1} ready`);
  };

  return (
    <Page
      width="list"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title="Waiter’s pad"
          actions={
            lastTrashed
              ? [{ value: "undo", label: "Undo throw away", short: "Undo", icon: <Undo2Icon /> }]
              : []
          }
          onAction={() => {
            if (!lastTrashed) return;
            setPile((prev) => [lastTrashed, ...prev]);
            setLastTrashed(null);
            toast.success("Restored sheet to pile");
          }}
        />
      }
      toolbar={
        <PageToolbar aria-label="Sheet destination">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented<Destination>
              aria-label="Tear-off destination"
              value={destination}
              onValueChange={setDestination}
            >
              <SegmentedItem value="pile">Torn pile</SegmentedItem>
              <SegmentedItem value="log">Append to #log</SegmentedItem>
              <SegmentedItem value="money">Money entry</SegmentedItem>
            </Segmented>
            <Badge variant="secondary">Sheet #{sheetNo}</Badge>
          </div>
        </PageToolbar>
      }
    >
      <PageSection
        id="active-sheet"
        title="Current sheet"
        description="Jot without naming a title, tear it off (Ctrl+Enter), and the next blank sheet is ready. Direct log-append uses existing POST /api/notes/{id}/append."
      >
        <div
          data-slot="pad-waiter-sheet"
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-border pb-2 text-xs text-muted-foreground">
            <span className="font-mono uppercase">
              {destination === "pile"
                ? `Sheet #${sheetNo} · Unfiled jot`
                : destination === "log"
                  ? `Quick log → ${logTarget}`
                  : "Quick ledger jot → Money"}
            </span>
            {destination === "log" && (
              <Select
                label="Target log note"
                value={logTarget}
                options={LOG_NOTES.map((n) => ({ value: n, label: n }))}
                onValueChange={setLogTarget}
              />
            )}
          </div>
          <FormField
            label="Quick note"
            labelHidden
            hint="No new schema needed: torn sheets are ordinary notes tagged #jot until filed."
          >
            <Textarea
              rows={4}
              value={draft}
              onValueChange={setDraft}
              placeholder={
                destination === "log"
                  ? "14:20 — Verified May backup restore on staging…"
                  : destination === "money"
                    ? "R$ 42,50 coffee beans #food #checking"
                    : "Jot a thought, phone number, task, or quote…"
              }
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  tearOff();
                }
              }}
            />
          </FormField>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border pt-3">
            <span className="text-xs text-muted-foreground">
              {appendedCount > 0
                ? `${appendedCount} log lines appended this session`
                : "Ctrl+Enter tears off and clears the sheet"}
            </span>
            <Button onClick={tearOff} disabled={!draft.trim()}>
              <ScissorsIcon />
              {destination === "pile"
                ? "Tear off sheet"
                : destination === "log"
                  ? "Append & next"
                  : "Send to Money"}
            </Button>
          </div>
        </div>
      </PageSection>

      <TornPileSection
        pile={pile}
        fileSpace={fileSpace}
        logTarget={logTarget}
        onFileSpaceChange={setFileSpace}
        onFile={(sheet, where) => {
          setPile((prev) => prev.filter((s) => s.id !== sheet.id));
          toast.success(`Filed into “${where}”`);
        }}
        onTrash={(sheet) => {
          setPile((prev) => prev.filter((s) => s.id !== sheet.id));
          setLastTrashed(sheet);
          toast("Threw sheet away (moved to Trash)");
        }}
      />
    </Page>
  );
}
