import { Refused } from "@/modules/blocks/ui/components/card-said";
import { type FormulaResult, formatResult } from "@/modules/formulas/domain/formula";
import { useViewTotals } from "@/modules/views/ui/hooks/totals.hook";
import { locale, t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

type Named = { name: string; value: FormulaResult };

/** Each total as its name and figure, wrapping on a narrow screen rather than overflowing. */
export function TotalsList({
  totals,
  className,
}: {
  totals: readonly Named[];
  className?: string;
}) {
  if (totals.length === 0) return null;
  return (
    <dl className={cn("flex flex-wrap gap-x-3 gap-y-0.5 text-caption tabular-nums", className)}>
      {totals.map(({ name, value }, i) => (
        <div key={name || i} className="flex items-baseline gap-1">
          {name && <dt className="text-muted-foreground">{name}</dt>}
          <dd className="wrap-anywhere">{formatResult(value, locale)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The view's totals over everything its search finds; a formula that fails says why. */
export function OverallTotals({
  grouped = false,
  className,
}: {
  grouped?: boolean;
  className?: string;
}) {
  const { overall, failed } = useViewTotals(grouped);
  if (failed)
    return (
      <div className={className}>
        <Refused failed={failed} />
      </div>
    );
  if (overall.length === 0) return null;
  return (
    <section aria-label={t.groups.totals} className={className}>
      <TotalsList totals={overall} />
    </section>
  );
}

/** One group's totals (a board column's or a section's), where the view grouped by one. */
export function GroupTotals({ groupKey, className }: { groupKey: string; className?: string }) {
  const { of } = useViewTotals(true);
  return <TotalsList totals={of(groupKey)} {...(className && { className })} />;
}
