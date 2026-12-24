import { PlusIcon, XIcon } from "lucide-react";
import { useRef } from "react";

import {
  isUntitled,
  newSample,
  type SampleDraft,
} from "@/modules/docs/ui/helpers/playground-draft";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { t } from "@/shared/ui/helpers/lang";

const says = t.docs.playground;

/** The playground's sample notes, each with a title and tags of its own. */
export function DocsSamples({
  samples,
  onChange,
}: {
  samples: readonly SampleDraft[];
  onChange: (samples: readonly SampleDraft[]) => void;
}) {
  const added = useRef<number | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const add = () => {
    const sample = newSample();
    added.current = sample.id;
    onChange([...samples, sample]);
  };
  const remove = (id: number) => {
    // The button pressed goes with its note, and the keyboard's focus with it.
    addButton.current?.focus();
    onChange(samples.filter((sample) => sample.id !== id));
  };
  const change = (id: number, patch: Partial<SampleDraft>) =>
    onChange(samples.map((sample) => (sample.id === id ? { ...sample, ...patch } : sample)));
  const focusAdded = (id: number) => (input: HTMLInputElement | null) => {
    if (!input || added.current !== id) return;
    added.current = null;
    input.focus();
  };
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="pb-1.5 text-xs font-medium text-muted-foreground">{says.samples}</legend>
      <p className="text-xs text-muted-foreground">{says.samplesHint}</p>
      {samples.map((sample, at) => (
        <fieldset
          key={sample.id}
          aria-label={says.sample(at + 1)}
          className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-2.5"
        >
          <div className="flex items-start gap-1.5">
            <FormField
              className="min-w-0 flex-1"
              label={says.sampleTitle}
              error={isUntitled(sample) ? says.untitled : undefined}
            >
              <Input
                ref={focusAdded(sample.id)}
                value={sample.title}
                onValueChange={(title) => change(sample.id, { title })}
              />
            </FormField>
            <IconButton
              className="mt-5.5"
              label={says.removeSample(at + 1)}
              onClick={() => remove(sample.id)}
            >
              <XIcon />
            </IconButton>
          </div>
          <FormField label={t.common.tags}>
            <Textarea
              rows={1}
              spellCheck={false}
              autoCapitalize="none"
              className="min-h-9 resize-none py-1.5"
              value={sample.tags}
              onValueChange={(tags) => change(sample.id, { tags })}
            />
          </FormField>
        </fieldset>
      ))}
      <Button ref={addButton} variant="outline" size="sm" className="self-start" onClick={add}>
        <PlusIcon />
        {says.addSample}
      </Button>
    </fieldset>
  );
}
