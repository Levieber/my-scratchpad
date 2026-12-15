import { usePropertyContext } from "@/web/components/notes/property-context";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import type { Note } from "@/web/lib/api";
import { cn } from "@/web/lib/utils";
import { type ShownProperty, shownProperties } from "@/web/lib/view-properties";

/**
 * A property value, with the rule it meets said in its label (a badge) as well as in colour: two
 * states read apart without telling one colour from another.
 */
export function PropertyValue({ shown }: { shown: ShownProperty }) {
  const rule = shown.highlight;
  return (
    <span data-highlight={rule?.tone}>
      <span className={cn(rule?.tone === "danger" && "font-medium text-destructive")}>
        {shown.text}
      </span>
      {rule && (
        <MetaBadge
          variant={rule.tone === "danger" ? "destructive" : "secondary"}
          className="ml-1.5 align-middle"
        >
          {rule.label}
        </MetaBadge>
      )}
    </span>
  );
}

/**
 * The properties the view shows of a note, as small labelled values (cards and rows); nothing
 * when it has none of them.
 */
export function PropertyValues({ note, className }: { note: Note; className?: string }) {
  const shown = shownProperties(note, usePropertyContext());
  if (!shown.length) return null;
  return (
    <span
      data-slot="pad-property-values"
      className={cn("flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground", className)}
    >
      {shown.map((p) => (
        <span key={p.name} className="min-w-0 wrap-anywhere">
          <span>{p.name}</span> <PropertyValue shown={p} />
        </span>
      ))}
    </span>
  );
}
