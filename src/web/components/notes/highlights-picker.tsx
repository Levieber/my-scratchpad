import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import {
  HIGHLIGHT_ICONS,
  HIGHLIGHT_STYLES,
  HIGHLIGHT_TONES,
  type HighlightRule,
} from "@/shared/layouts";
import { parseWhen } from "@/shared/properties";
import { Button } from "@/web/components/shell/button";
import { ChipButton } from "@/web/components/shell/chip";
import { SingleChoice, SingleChoiceItem } from "@/web/components/shell/choice";
import { FormField } from "@/web/components/shell/form-field";
import { IconButton } from "@/web/components/shell/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Select } from "@/web/components/shell/select";
import { Input } from "@/web/components/shell/text-input";
import { t } from "@/web/lib/lang";

const TONES = {
  danger: t.properties.danger,
  warning: t.properties.warning,
  success: t.properties.success,
} as const;
const STYLES = { chip: t.properties.chip, text: t.properties.plainText } as const;

const isValid = (when: string) => parseWhen(when) !== null;

/** A rule is kept once it has a comparison search understands and a label to say it with. */
const complete = (rule: HighlightRule) => isValid(rule.when) && rule.label.trim() !== "";

/**
 * Editing a view's highlight rules: each a comparison on a property (as search writes it), a tone
 * and the label shown beside the value. The draft starts again from the stored rules whenever
 * they change elsewhere.
 */
export function HighlightsPicker({
  rules,
  onChange,
}: {
  rules: readonly HighlightRule[];
  onChange: (next: HighlightRule[]) => void;
}) {
  return <Picker key={JSON.stringify(rules)} rules={rules} onChange={onChange} />;
}

function Picker({
  rules,
  onChange,
}: {
  rules: readonly HighlightRule[];
  onChange: (next: HighlightRule[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<HighlightRule[]>(() => rules.map((r) => ({ ...r })));
  const change = (at: number, patch: Partial<HighlightRule>) =>
    setDraft((d) => d.map((r, i) => (i === at ? { ...r, ...patch } : r)));
  // Automatic is no icon at all, so the rule stays as a newer app may also read it.
  const setIcon = (at: number, icon: string) =>
    setDraft((d) =>
      d.map((r, i) => {
        if (i !== at) return r;
        const { icon: _, ...rest } = r;
        const chosen = HIGHLIGHT_ICONS.find((x) => x === icon);
        return chosen ? { ...rest, icon: chosen } : rest;
      }),
    );
  const typed = draft.filter((r) => r.when.trim() !== "");
  const valid = typed.every(complete);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<ChipButton />}>
        {rules.length ? t.properties.highlightCount(rules.length) : t.properties.highlights}
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={t.properties.pickHighlights}>
        <form
          className="flex flex-col gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            onChange(typed.map((r) => ({ ...r, when: r.when.trim(), label: r.label.trim() })));
            setOpen(false);
          }}
        >
          <p className="text-xs text-muted-foreground">{t.properties.highlightHelp}</p>
          {draft.map((rule, at) => (
            <fieldset
              key={at}
              className="flex flex-col gap-1.5 rounded-md border border-border p-2"
            >
              <legend className="px-1 text-xs text-muted-foreground">
                {t.properties.rule(at + 1)}
              </legend>
              <FormField
                label={t.properties.when}
                {...(rule.when.trim() &&
                  !isValid(rule.when) && { error: t.properties.invalidWhen })}
              >
                <Input
                  value={rule.when}
                  placeholder={t.properties.whenExample}
                  onValueChange={(when) => change(at, { when })}
                />
              </FormField>
              <FormField label={t.properties.ruleLabel}>
                <Input
                  value={rule.label}
                  placeholder={t.properties.ruleLabelExample}
                  onValueChange={(label) => change(at, { label })}
                />
              </FormField>
              <SingleChoice<NonNullable<HighlightRule["style"]>>
                aria-label={`${t.properties.style}, ${t.properties.rule(at + 1)}`}
                variant="outline"
                size="sm"
                spacing={0}
                value={rule.style ?? "chip"}
                onValueChange={(style) => change(at, { style })}
              >
                {HIGHLIGHT_STYLES.map((style) => (
                  <SingleChoiceItem key={style} value={style} className="h-8 px-2.5 text-xs">
                    {STYLES[style]}
                  </SingleChoiceItem>
                ))}
              </SingleChoice>
              <Select
                label={`${t.properties.icon}, ${t.properties.rule(at + 1)}`}
                allOption={{ label: t.properties.automaticIcon }}
                options={HIGHLIGHT_ICONS.map((icon) => ({
                  value: icon,
                  label: t.properties.icons[icon],
                }))}
                value={rule.icon ?? ""}
                onValueChange={(icon) => setIcon(at, icon)}
              />
              <div className="flex items-center justify-between gap-2">
                <SingleChoice<HighlightRule["tone"]>
                  aria-label={`${t.properties.tone}, ${t.properties.rule(at + 1)}`}
                  variant="outline"
                  size="sm"
                  spacing={0}
                  value={rule.tone}
                  onValueChange={(tone) => change(at, { tone })}
                >
                  {HIGHLIGHT_TONES.map((tone) => (
                    <SingleChoiceItem key={tone} value={tone} className="h-8 px-2.5 text-xs">
                      {TONES[tone]}
                    </SingleChoiceItem>
                  ))}
                </SingleChoice>
                <IconButton
                  label={t.properties.removeRule(at + 1)}
                  onClick={() => setDraft((d) => d.filter((_, i) => i !== at))}
                >
                  <XIcon aria-hidden="true" />
                </IconButton>
              </div>
            </fieldset>
          ))}
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDraft((d) => [...d, { when: "", tone: "danger", label: "" }])}
            >
              <PlusIcon aria-hidden="true" />
              {t.properties.addRule}
            </Button>
            <Button type="submit" size="sm" disabled={!valid}>
              {t.properties.apply}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
