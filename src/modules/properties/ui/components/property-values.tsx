import {
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  FlagIcon,
  type LucideIcon,
  TriangleAlertIcon,
} from "lucide-react";

import type { Note } from "@/app/ui/helpers/api";
import { usePropertyContext } from "@/modules/properties/ui/components/property-context";
import type { HighlightIcon, HighlightTone } from "@/modules/views/domain/layouts";
import {
  type ShownProperty,
  shownProperties,
  shownProperty,
} from "@/modules/views/ui/helpers/view-properties";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { cn } from "@/shared/ui/helpers/utils";

const ICONS: Record<HighlightIcon, LucideIcon> = {
  calendar: CalendarIcon,
  clock: ClockIcon,
  alert: TriangleAlertIcon,
  check: CheckIcon,
  flag: FlagIcon,
};

// A chip is tinted, and danger keeps its edge: the states read apart by more than hue.
const TONES: Record<HighlightTone, string> = {
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
  warning: "border-transparent bg-warning/14 text-warning",
  success: "border-transparent bg-success/10 text-success",
};
const TEXT_TONES: Record<HighlightTone, string> = {
  danger: "font-medium text-destructive",
  warning: "font-medium text-warning",
  success: "font-medium text-success",
};

/**
 * A property value as its kind says: a date is a chip with a calendar, a word a muted pill, a
 * number plain. A rule it meets draws it by the rule's tone, icon and style, with its label
 * ("Due 11 Dec · Overdue"), so the state is said in words as well as colour. `name` goes in front
 * where the column's header doesn't say it (a card).
 */
export function PropertyValue({ shown, name }: { shown: ShownProperty; name?: string }) {
  const rule = shown.highlight;
  // A card, which names the property itself, is short of room: its dates go without a year.
  const value = name ? shown.brief : shown.text;
  const text = [name, value, rule?.label].filter(Boolean).join(" · ");
  if (rule?.style === "text")
    return (
      <span data-highlight={rule.tone} className={TEXT_TONES[rule.tone]}>
        {name && `${name} `}
        {value} · {rule.label}
      </span>
    );
  const icon = rule?.icon ?? (shown.kind === "date" ? "calendar" : undefined);
  const Icon = icon && ICONS[icon];
  if (rule || Icon) {
    return (
      // A MetaBadge, so it is as tall as every other badge on the line; on one line, its text cut
      // short (and whole in the title) rather than wrapped into a taller one.
      <MetaBadge
        data-highlight={rule?.tone}
        variant={rule ? "outline" : "muted"}
        title={text}
        className={cn("max-w-full", rule && TONES[rule.tone])}
      >
        {Icon && <Icon aria-hidden="true" />}
        {/* The value gives way first: the label is the state said in words, so it stays whole until the badge is narrower than the label itself, where it is cut with an ellipsis. */}
        <span className="min-w-0 truncate">
          {name && <span className="capitalize">{name} </span>}
          {value}
          {rule && " ·"}
        </span>
        {rule && <span className="min-w-0 shrink-0 truncate">{rule.label}</span>}
      </MetaBadge>
    );
  }
  if (shown.kind === "text")
    return (
      // Where there's no room it is cut at its end: a badge centres its text, which would cut both.
      <MetaBadge variant="muted" title={text} className="max-w-full">
        <span className="min-w-0 truncate">{text}</span>
      </MetaBadge>
    );
  return <span>{name ? `${name} ${value}` : value}</span>;
}

/**
 * The properties the view shows of a note (cards and rows); nothing when it has none of them.
 */
export function PropertyValues({ note, className }: { note: Note; className?: string }) {
  const shown = shownProperties(note, usePropertyContext());
  if (!shown.length) return null;
  return (
    <span
      data-slot="pad-property-values"
      className={cn("flex flex-wrap items-center gap-1 text-xs text-muted-foreground", className)}
    >
      {shown.map((p) => (
        <PropertyValue key={p.name} shown={p} name={p.name} />
      ))}
    </span>
  );
}

/** A note's value of a property column; empty without one. */
export function PropertyCell({ note, name }: { note: Note; name: string }) {
  const shown = shownProperty(note, name, usePropertyContext());
  return shown ? <PropertyValue shown={shown} /> : null;
}
