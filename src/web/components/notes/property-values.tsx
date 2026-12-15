import { MetaBadge } from "@/web/components/shell/meta-badge";
import { usePropertyContext } from "@/web/hooks/view-properties.hook";
import type { Note } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";
import { type ShownProperty, shownProperties } from "@/web/lib/view-properties";

/**
 * A value of the deadline property, with where it stands said in words (a badge) as well as in
 * colour: overdue and close read apart without telling reds from each other.
 */
export function PropertyValue({ shown }: { shown: ShownProperty }) {
  return (
    <span data-deadline={shown.state ?? undefined}>
      <span className={cn(shown.state === "overdue" && "font-medium text-destructive")}>
        {shown.text}
      </span>
      {shown.state && (
        <MetaBadge
          variant={shown.state === "overdue" ? "destructive" : "secondary"}
          className="ml-1.5 align-middle"
        >
          {shown.state === "overdue" ? t.properties.overdue : t.properties.dueSoon}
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
