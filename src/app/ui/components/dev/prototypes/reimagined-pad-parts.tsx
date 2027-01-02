import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Select } from "@/shared/ui/components/controls/select";
import { Input } from "@/shared/ui/components/controls/text-input";

export type PadActionMode = "pile" | "append" | "space" | "expense";

export type PadPreset = {
  id: string;
  name: string;
  mode: PadActionMode;
  target: string;
  tags: string[];
  placeholder: string;
  quickAccess: boolean;
};

export const INITIAL_PRESETS: PadPreset[] = [
  {
    id: "pr-jot",
    name: "Scratch jot",
    mode: "pile",
    target: "Torn pile",
    tags: ["jot"],
    placeholder: "Quick thought, quote, or phone number — triage later…",
    quickAccess: true,
  },
  {
    id: "pr-log",
    name: "Daily #log",
    mode: "append",
    target: "Log: Autumn Release",
    tags: ["log"],
    placeholder: "Timestamped line appended directly to your #log note…",
    quickAccess: true,
  },
  {
    id: "pr-money",
    name: "Quick expense",
    mode: "expense",
    target: "Money",
    tags: ["entry", "category:food"],
    placeholder: "Description (e.g. Bakery coffee beans)…",
    quickAccess: true,
  },
  {
    id: "pr-agent",
    name: "Agent handoff",
    mode: "space",
    target: "Autumn Release",
    tags: ["plan", "for:agent"],
    placeholder: "Task or spec note for claude-code / codex to pick up…",
    quickAccess: true,
  },
];

export function PresetBuilder({
  onCreate,
  onCancel,
}: {
  onCreate: (preset: Omit<PadPreset, "id">) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [mode, setMode] = useState<PadActionMode>("space");
  const [target, setTarget] = useState("Reading & Ideas");
  const [tagsText, setTagsText] = useState("idea, bookmark");

  const save = () => {
    if (!name.trim()) return;
    onCreate({
      name: name.trim(),
      mode,
      target: target.trim() || "Torn pile",
      tags: tagsText
        .split(",")
        .map((s) => s.trim().replace(/^#/, ""))
        .filter(Boolean),
      placeholder: `Capture into ${target.trim() || "pile"}…`,
      quickAccess: true,
    });
  };

  return (
    <section
      data-slot="pad-preset-builder"
      aria-label="New quick-capture preset"
      className="flex flex-col gap-3 rounded-lg border border-primary/35 bg-card p-4"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
        <h2 className="text-sm font-semibold">New custom Waiter’s pad preset</h2>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          <XIcon />
          Cancel
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField label="Preset name">
          <Input value={name} onValueChange={setName} placeholder="e.g. Reading clip, Bug report" />
        </FormField>
        <FormField label="When torn off">
          <Select
            label="When torn off"
            value={mode}
            options={[
              { value: "pile", label: "Drop into Torn pile" },
              { value: "space", label: "Create note inside Notebook" },
              { value: "append", label: "Append timestamped line to #log" },
              { value: "expense", label: "Record Money entry (with amount)" },
            ]}
            onValueChange={(v) => setMode(v as PadActionMode)}
          />
        </FormField>
        <FormField label={mode === "append" ? "Target #log note" : "Target Notebook"}>
          <Input value={target} onValueChange={setTarget} />
        </FormField>
        <FormField label="Default tags (comma separated)">
          <Input value={tagsText} onValueChange={setTagsText} />
        </FormField>
      </div>
      <div className="flex justify-end">
        <Button onClick={save} disabled={!name.trim()}>
          <PlusIcon />
          Add preset to Quick Access
        </Button>
      </div>
    </section>
  );
}
