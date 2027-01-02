import { ImageIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/shared/ui/components/content/badge";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { cn } from "@/shared/ui/helpers/utils";

import type { GalleryCard } from "./reimagined-data";
import { COVER_BAND, COVER_SPINE } from "./stationery-tokens";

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

export const ALL_PROP_KEYS: readonly CardPropKey[] = ["amount", "due", "category", "priority"];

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

export function GalleryCardTile({
  card,
  prefs,
  masonry,
}: {
  card: GalleryCard;
  prefs: CardFieldPrefs;
  masonry: boolean;
}) {
  const chosenProps = prefs.props.filter((k) => card.props[k]);
  return (
    <ClickableCard
      className={cn(
        "min-w-0 overflow-hidden border-l-4 p-0",
        COVER_SPINE[card.tone],
        masonry && "mb-3 break-inside-avoid",
      )}
    >
      {prefs.showVisual && card.visual && (
        <div
          className={cn("flex flex-col gap-0.5 border-b px-3 py-3 text-xs", COVER_BAND[card.tone])}
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <ImageIcon aria-hidden="true" className="size-3.5" />
            {card.visual.label}
          </span>
          <span className="opacity-85">{card.visual.caption}</span>
        </div>
      )}

      <div className={cn("flex flex-1 flex-col gap-2", prefs.compact ? "p-2.5" : "p-3.5")}>
        {prefs.showSpace && (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate font-medium">{card.space}</span>
            <span className="flex-none font-mono text-label uppercase">{card.status}</span>
          </div>
        )}

        <CoverButton onClick={() => toast(`Opens “${card.title}”`)}>
          <span className="text-sm">{card.title}</span>
        </CoverButton>

        {prefs.showPreview && (
          <p
            className={cn(
              "text-caption text-muted-foreground wrap-anywhere",
              !masonry && "line-clamp-3",
            )}
          >
            {card.body}
          </p>
        )}

        {prefs.showChecklist && card.checklist && (
          <div className="flex flex-col gap-1 rounded-md bg-muted/50 px-2.5 py-2 text-xs">
            <span className="font-medium text-muted-foreground tabular-nums">
              {card.checklist.done}/{card.checklist.total} done
            </span>
            {masonry && (
              <ul className="flex flex-col gap-0.5 font-mono text-label text-muted-foreground">
                {card.checklist.lines.map((line) => (
                  <li key={line} className="truncate">
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {chosenProps.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {chosenProps.map((key) => (
              <Badge key={key} variant="outline" className="font-mono text-label">
                {key}: {card.props[key]}
              </Badge>
            ))}
          </div>
        )}

        {(prefs.showTags || prefs.showAuthor) && (
          <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 border-t border-border pt-2 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-1">
              {prefs.showTags &&
                card.tags.slice(0, 3).map((tag) => (
                  <MetaBadge key={tag} variant="muted">
                    #{tag}
                  </MetaBadge>
                ))}
              {prefs.showAuthor && card.author !== "You" && (
                <MetaBadge variant="secondary">{card.author}</MetaBadge>
              )}
            </div>
            <span className="flex-none tabular-nums">{card.updated}</span>
          </div>
        )}
      </div>
    </ClickableCard>
  );
}
