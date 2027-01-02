import { NotebookPenIcon, PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import {
  INITIAL_PRESETS,
  type PadPreset,
  PresetBuilder,
} from "@/app/ui/components/dev/prototypes/reimagined-pad-parts";
import {
  PAD_SPACES,
  TornPileSection,
  type TornSheet,
} from "@/app/ui/components/dev/prototypes/waiters-pad-parts";
import { Badge } from "@/shared/ui/components/content/badge";
import { ChipToggle } from "@/shared/ui/components/content/chip";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { SingleChoice } from "@/shared/ui/components/controls/choice";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";

export function LivePadScreen({
  pile,
  onCapture,
  onFileSheet,
  onTrashSheet,
}: {
  pile: readonly TornSheet[];
  onCapture: (preset: PadPreset, text: string, amount?: string) => void;
  onFileSheet: (sheet: TornSheet, where: string) => void;
  onTrashSheet: (sheet: TornSheet) => void;
}) {
  const seq = useRef(1);
  const [presets, setPresets] = useState<PadPreset[]>(INITIAL_PRESETS);
  const [activeId, setActiveId] = useState<string>(INITIAL_PRESETS[0]!.id);
  const [building, setBuilding] = useState(false);
  const [draft, setDraft] = useState("");
  const [amount, setAmount] = useState("-42.50");
  const [jotNo, setJotNo] = useState(pile.length + 1);
  const [fileSpace, setFileSpace] = useState<string>(PAD_SPACES[0]);
  const preset = presets.find((p) => p.id === activeId) ?? presets[0]!;

  const submit = () => {
    if (!draft.trim()) return;
    onCapture(preset, draft.trim(), amount);
    setDraft("");
    setJotNo((n) => n + 1);
  };

  return (
    <Page
      width="list"
      header={
        <PageHeader
          leading={<RailToggle />}
          title="Quick jot"
          actions={[
            {
              value: "new-preset",
              label: building ? "Close builder" : "New preset",
              short: "Preset",
              icon: building ? <SlidersHorizontalIcon /> : <PlusIcon />,
            },
          ]}
          onAction={() => setBuilding((v) => !v)}
        />
      }
      toolbar={
        <PageToolbar aria-label="Quick jot presets">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SingleChoice
              aria-label="Quick jot preset"
              value={activeId}
              onValueChange={setActiveId}
              spacing={1}
              className="flex-wrap"
            >
              {presets.map((p) => (
                <ChipToggle key={p.id} value={p.id}>
                  {p.name}
                </ChipToggle>
              ))}
            </SingleChoice>
            <Badge variant="secondary">Jot #{jotNo}</Badge>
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
      <PageSection id="live-jot" title={preset.name} description={`Target: ${preset.target}`}>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-border pb-2 text-xs text-muted-foreground">
            <span className="font-mono uppercase">
              Jot #{jotNo} → {preset.target}
            </span>
            <div className="flex flex-wrap gap-1">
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
          <FormField label="Quick jot text" labelHidden>
            <Textarea
              rows={3}
              value={draft}
              onValueChange={setDraft}
              placeholder={preset.placeholder}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  submit();
                }
              }}
            />
          </FormField>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border pt-3">
            <span className="text-xs text-muted-foreground">Ctrl+Enter saves & prepares next</span>
            <Button onClick={submit} disabled={!draft.trim()}>
              <NotebookPenIcon />
              {preset.mode === "append"
                ? "Append & next"
                : preset.mode === "expense"
                  ? "Record & next"
                  : "Save jot"}
            </Button>
          </div>
        </div>
      </PageSection>
      <TornPileSection
        pile={pile}
        fileSpace={fileSpace}
        logTarget="Log: Autumn Release"
        onFileSpaceChange={setFileSpace}
        onFile={onFileSheet}
        onTrash={onTrashSheet}
      />
    </Page>
  );
}
