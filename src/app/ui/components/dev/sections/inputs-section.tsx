import { useState } from "react";

import { CompletionCards } from "@/app/ui/components/dev/sections/completion-cards";
import { PickerCards } from "@/app/ui/components/dev/sections/picker-cards";
import { ShowcaseCard } from "@/app/ui/components/dev/workbench-frame";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { PageSection } from "@/shared/ui/components/frame/page";

export function InputsSection() {
  const [name, setName] = useState("Q3 roadmap");
  const [notes, setNotes] = useState("Draft notes for the next sprint.");

  return (
    <PageSection
      id="inputs"
      title="Inputs & forms"
      description="Text fields, invalid/disabled states, input groups, single and multi-select pickers, calendar, combobox, and caret completion."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ShowcaseCard title="FormField, Input & Textarea" note="default, hint, disabled, invalid">
          <FormField label="Note title">
            <Input value={name} onValueChange={setName} placeholder="Untitled" />
          </FormField>
          <FormField
            label="Username"
            hint="3–32 characters: letters, digits, dots, underscores, or hyphens (lowercased)."
          >
            <Input defaultValue="alice" />
          </FormField>
          <FormField label="Disabled field">
            <Input value="Read-only value" disabled readOnly />
          </FormField>
          <FormField
            label="View name (invalid)"
            hint="Must be unique across saved views."
            error="A view with this name already exists."
          >
            <Input defaultValue="Tasks" aria-invalid={true} />
          </FormField>
          <FormField label="Summary">
            <Textarea value={notes} onValueChange={setNotes} rows={2} />
          </FormField>
          <FormField label="Blocked summary (invalid)" error="Body must not be empty.">
            <Textarea defaultValue="" aria-invalid={true} rows={2} placeholder="Write something…" />
          </FormField>
        </ShowcaseCard>

        <PickerCards />
        <CompletionCards />
      </div>
    </PageSection>
  );
}
