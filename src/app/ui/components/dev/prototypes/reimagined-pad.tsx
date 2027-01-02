import { PlusIcon, ScissorsIcon, SlidersHorizontalIcon, Undo2Icon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/shared/ui/components/content/badge";
import { ChipToggle } from "@/shared/ui/components/content/chip";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { SingleChoice } from "@/shared/ui/components/controls/choice";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";

import { INITIAL_PRESETS, type PadPreset, PresetBuilder } from "./reimagined-pad-parts";
import type { PrototypeProps } from "./starter";
import { INITIAL_PILE, PAD_SPACES, TornPileSection, type TornSheet } from "./waiters-pad-parts";

/**
 * Reimagined Quick-Access Waiter's Pad: user-customizable capture presets (backed by existing
 * notes, append, and pad-form) so quick jots, human #log entries, expenses, and agent handoffs
 * all live one tap away.
 */
export function ReimaginedPadPrototype({ bare = false, state = "full" }: PrototypeProps) {
  const isEmpty = state === "empty";
  const seq = useRef(1);
  const [presets, setPresets] = useState<PadPreset[]>(INITIAL_PRESETS);
  const [activeId, setActiveId] = useState<string>(INITIAL_PRESETS[0]!.id);
  const [building, setBuilding] = useState(state === "customize");
  const [draft, setDraft] = useState("");
  const [amount, setAmount] = useState("-42.50");
  const [sheetNo, setSheetNo] = useState(isEmpty ? 1 : 5);
  const [pile, setPile] = useState<TornSheet[]>(isEmpty ? [] : INITIAL_PILE);
  const [fileSpace, setFileSpace] = useState<string>(PAD_SPACES[0]);
  const [lastTrashed, setLastTrashed] = useState<TornSheet | null>(null);

  const preset = presets.find((p) => p.id === activeId) ?? presets[0]!;

  const tearOff = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    setSheetNo((n) => n + 1);
    if (preset.mode === "pile") {
      setPile((prev) => [
        { id: `sh-${seq.current++}`, text, tornAt: "Just now", hintTag: preset.tags[0] ?? "jot" },
        ...prev,
      ]);
      toast.success(`Torn off to pile — sheet #${sheetNo + 1} ready`);
    } else if (preset.mode === "append") {
      toast.success(`Appended timestamped line to “${preset.target}”`);
    } else if (preset.mode === "expense") {
      toast.success(`Recorded ${amount} “${text}” in ${preset.target}`);
    } else {
      toast.success(`Created note in “${preset.target}” (#${preset.tags.join(" #")})`);
    }
  };

  return (
    <Page
      width="list"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title="Quick-Access Pad"
          actions={[
            ...(lastTrashed
              ? [{ value: "undo", label: "Undo throw away", short: "Undo", icon: <Undo2Icon /> }]
              : []),
            {
              value: "new-preset",
              label: building ? "Close builder" : "New preset",
              short: "Preset",
              icon: building ? <SlidersHorizontalIcon /> : <PlusIcon />,
            },
          ]}
          onAction={(a) => {
            if (a === "new-preset") setBuilding((open) => !open);
            else if (a === "undo" && lastTrashed) {
              setPile((prev) => [lastTrashed, ...prev]);
              setLastTrashed(null);
            }
          }}
        />
      }
      toolbar={
        <PageToolbar aria-label="Capture presets">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SingleChoice
              aria-label="Active capture preset"
              value={activeId}
              onValueChange={setActiveId}
              spacing={1.5}
              className="flex-wrap"
            >
              {presets.map((p) => (
                <ChipToggle key={p.id} value={p.id}>
                  {p.name}
                </ChipToggle>
              ))}
            </SingleChoice>
            <Badge variant="secondary">Sheet #{sheetNo}</Badge>
          </div>
        </PageToolbar>
      }
    >
      {building && (
        <PresetBuilder
          onCancel={() => setBuilding(false)}
          onCreate={(created) => {
            const id = `pr-${seq.current++}`;
            setPresets((prev) => [...prev, { ...created, id }]);
            setActiveId(id);
            setBuilding(false);
            toast.success(`Added preset “${created.name}”`);
          }}
        />
      )}

      <PageSection
        id="preset-sheet"
        title={preset.name}
        description={`Target: ${preset.target} · Mode: ${preset.mode} · Synced across Desk widget, global Quick Jot, and pad CLI.`}
      >
        <div
          data-slot="pad-custom-sheet"
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-border pb-2 text-xs text-muted-foreground">
            <span className="font-mono uppercase">
              Sheet #{sheetNo} → {preset.target}
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {preset.tags.map((tag) => (
                <MetaBadge key={tag} variant="muted">
                  #{tag}
                </MetaBadge>
              ))}
            </div>
          </div>

          {preset.mode === "expense" && (
            <FormField label="Amount (BRL, minus for expense)" className="w-48 max-w-full">
              <Input type="text" inputMode="decimal" value={amount} onValueChange={setAmount} />
            </FormField>
          )}

          <FormField label="Sheet content" labelHidden>
            <Textarea
              rows={3}
              value={draft}
              onValueChange={setDraft}
              placeholder={preset.placeholder}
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
              Ctrl+Enter tears off & prepares next
            </span>
            <Button onClick={tearOff} disabled={!draft.trim()}>
              <ScissorsIcon />
              {preset.mode === "append"
                ? "Append & next"
                : preset.mode === "expense"
                  ? "Record & next"
                  : "Tear off sheet"}
            </Button>
          </div>
        </div>
      </PageSection>

      <TornPileSection
        pile={pile}
        fileSpace={fileSpace}
        logTarget="Log: Autumn Release"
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
