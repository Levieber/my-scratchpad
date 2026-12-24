import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { parseFormula } from "@/modules/formulas/domain/formula";
import { parseWhen } from "@/modules/properties/domain/properties";
import {
  HIGHLIGHT_ICONS,
  HIGHLIGHT_STYLES,
  HIGHLIGHT_TONES,
  type HighlightRule,
  formulaOfRule,
  isFormulaRule,
} from "@/modules/views/domain/layouts";
import { Button } from "@/shared/ui/components/controls/button";
import { SingleChoice, SingleChoiceItem } from "@/shared/ui/components/controls/choice";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Select } from "@/shared/ui/components/controls/select";
import { Input } from "@/shared/ui/components/controls/text-input";
import { t } from "@/shared/ui/helpers/lang";

const TONES = {
  danger: t.properties.danger,
  warning: t.properties.warning,
  success: t.properties.success,
} as const;
const STYLES = { chip: t.properties.chip, text: t.properties.plainText } as const;

// A comparison as search writes it, or `= formula` (a condition over the note's formulas and the
// view's inputs) with the property or formula it colours.
const isValid = (when: string) => {
  if (!isFormulaRule(when)) return parseWhen(when) !== null;
  try {
    parseFormula(formulaOfRule(when));
    return true;
  } catch {
    return false;
  }
};

/** A rule is kept once it has a condition that reads and a label to say it with. */
const complete = (rule: HighlightRule) =>
  isValid(rule.when) &&
  rule.label.trim() !== "" &&
  (!isFormulaRule(rule.when) || (rule.on ?? "").trim() !== "");

/**
 * Editing a view's highlight rules: each a comparison on a property (as search writes it), a tone
 * and the label shown beside the value. The draft starts again from the stored rules whenever
 * they change elsewhere. `onDone` runs once they are applied.
 */
export function HighlightsForm({
  rules,
  onChange,
  onDone,
}: {
  rules: readonly HighlightRule[];
  onChange: (next: HighlightRule[]) => void;
  onDone: () => void;
}) {
  return <Form key={JSON.stringify(rules)} rules={rules} onChange={onChange} onDone={onDone} />;
}

function Form({
  rules,
  onChange,
  onDone,
}: {
  rules: readonly HighlightRule[];
  onChange: (next: HighlightRule[]) => void;
  onDone: () => void;
}) {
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
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onChange(
          typed.map(({ on, ...r }) => ({
            ...r,
            when: r.when.trim(),
            label: r.label.trim(),
            ...(isFormulaRule(r.when) && on && { on: on.trim().toLowerCase() }),
          })),
        );
        onDone();
      }}
    >
      <p className="text-xs text-muted-foreground">{t.properties.highlightHelp}</p>
      {draft.map((rule, at) => (
        <fieldset key={at} className="flex flex-col gap-1.5 rounded-md border border-border p-2">
          <legend className="px-1 text-xs text-muted-foreground">
            {t.properties.rule(at + 1)}
          </legend>
          <FormField
            label={t.properties.when}
            {...(rule.when.trim() && !isValid(rule.when) && { error: t.properties.invalidWhen })}
          >
            <Input
              value={rule.when}
              placeholder={t.properties.whenExample}
              onValueChange={(when) => change(at, { when })}
            />
          </FormField>
          {isFormulaRule(rule.when) && (
            <FormField label={t.properties.ruleOn}>
              <Input
                value={rule.on ?? ""}
                placeholder={t.properties.ruleOnExample}
                onValueChange={(on) => change(at, { on })}
              />
            </FormField>
          )}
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
  );
}
