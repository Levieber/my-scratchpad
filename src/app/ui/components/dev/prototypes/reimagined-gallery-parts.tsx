import { Checkbox } from "@/shared/ui/components/controls/checkbox";

export type CardPropKey = "amount" | "due" | "category" | "priority";

export type CardFieldPrefs = {
  showPreview: boolean;
  showVisual: boolean;
  showChecklist: boolean;
  showTags: boolean;
  showAuthor: boolean;
  showSpace: boolean;
  props: CardPropKey[];
  compact: boolean;
};

const ALL_PROP_KEYS: readonly CardPropKey[] = ["amount", "due", "category", "priority"];

export function CardPrefsPanel({
  prefs,
  onChange,
}: {
  prefs: CardFieldPrefs;
  onChange: (next: CardFieldPrefs) => void;
}) {
  const toggleProp = (key: CardPropKey, on: boolean) => {
    const next = on ? [...prefs.props, key] : prefs.props.filter((p) => p !== key);
    onChange({ ...prefs, props: next });
  };
  return (
    <section
      data-slot="pad-gallery-prefs"
      aria-label="Customize card display"
      className="flex flex-col gap-3 rounded-lg border border-primary/35 bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-xs font-semibold text-muted-foreground uppercase">Card fields</span>
        {(
          [
            ["showPreview", "Preview text"],
            ["showVisual", "Visual / swatch"],
            ["showChecklist", "Checklist"],
            ["showTags", "Tags"],
            ["showAuthor", "Author"],
            ["showSpace", "Notebook"],
            ["compact", "Compact"],
          ] as const
        ).map(([key, label]) => (
          <Checkbox
            key={key}
            value={prefs[key]}
            onValueChange={(v) => onChange({ ...prefs, [key]: v })}
            label={label}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-2.5 text-sm">
        <span className="text-xs font-semibold text-muted-foreground uppercase">
          Shown properties
        </span>
        {ALL_PROP_KEYS.map((prop) => (
          <Checkbox
            key={prop}
            value={prefs.props.includes(prop)}
            onValueChange={(v) => toggleProp(prop, v)}
            label={`${prop}:`}
            labelClassName="font-mono text-xs"
          />
        ))}
      </div>
    </section>
  );
}
