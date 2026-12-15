import { usePropertyContext } from "@/web/hooks/view-properties.hook";
import type { Note } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";
import { type ShownProperty, shownProperties } from "@/web/lib/view-properties";

/**
 * A value of the deadline property, coloured by where it stands. The words are for those who
 * can't see the colour.
 */
export function PropertyValue({ shown }: { shown: ShownProperty }) {
  return (
    <span
      data-deadline={shown.state ?? undefined}
      className={cn(
        shown.state === "overdue" && "font-medium text-destructive",
        shown.state === "close" && "font-medium text-accent-foreground",
      )}
    >
      {shown.text}
      {shown.state && (
        <span className="sr-only">
          {" "}
          ({shown.state === "overdue" ? t.properties.overdue : t.properties.dueSoon})
        </span>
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
