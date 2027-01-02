import { ScissorsIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  INITIAL_PRESETS,
  type PadPreset,
} from "@/app/ui/components/dev/prototypes/reimagined-pad-parts";
import { ChipToggle } from "@/shared/ui/components/content/chip";
import { Button } from "@/shared/ui/components/controls/button";
import { SingleChoice } from "@/shared/ui/components/controls/choice";
import { Textarea } from "@/shared/ui/components/controls/text-input";
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui/components/overlays/dialog";

export function QuickPadDrawer({
  open,
  onOpenChange,
  onTearOff,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTearOff: (preset: PadPreset, text: string) => void;
}) {
  const [presetId, setPresetId] = useState(INITIAL_PRESETS[0]!.id);
  const [text, setText] = useState("");
  const preset = INITIAL_PRESETS.find((p) => p.id === presetId) ?? INITIAL_PRESETS[0]!;

  const send = () => {
    if (!text.trim()) return;
    onTearOff(preset, text.trim());
    setText("");
    toast.success(`Torn off via “${preset.name}” → ${preset.target}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <DialogTitle className="text-base font-semibold">Quick-Access Waiter’s Pad</DialogTitle>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Close quick pad"
            onClick={() => onOpenChange(false)}
          >
            <XIcon />
          </Button>
        </div>
        <SingleChoice
          aria-label="Quick capture preset"
          value={presetId}
          onValueChange={setPresetId}
          spacing={1}
          className="flex-wrap"
        >
          {INITIAL_PRESETS.map((p) => (
            <ChipToggle key={p.id} value={p.id}>
              {p.name}
            </ChipToggle>
          ))}
        </SingleChoice>
        <Textarea
          aria-label="Quick jot text"
          rows={4}
          value={text}
          onValueChange={setText}
          placeholder={preset.placeholder}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            Target: {preset.target} · Ctrl+Enter tears off & stays open
          </span>
          <Button onClick={send} disabled={!text.trim()}>
            <ScissorsIcon />
            Tear off
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
