import { type PadTotalData, totalKey } from "@/shared/components";
import { type TotalsAnswer } from "@/shared/formula";
import { TotalsList } from "@/web/components/notes/totals-line";
import { useTotalCard } from "@/web/hooks/totals.hook";
import type { SharedNote } from "@/web/lib/api";
import { locale, t } from "@/web/lib/lang";
import { parseGroupLabel } from "@/web/lib/total-groups";
import { cn } from "@/web/lib/utils";

const CARD =
  "flex min-w-0 flex-col gap-1.5 rounded-lg border border-border bg-background px-4 py-3 text-left text-base/normal";

function CardBody({
  total,
  answer,
  failed = null,
}: {
  total: PadTotalData;
  answer: TotalsAnswer | null;
  failed?: string | null;
}) {
  const heading = total.label ?? answer?.totals[0]?.name ?? total.total;
  return (
    <>
      <span className="truncate text-label font-semibold tracking-wider text-muted-foreground uppercase">
        {heading}
      </span>
      {failed ? (
        <span role="alert" className="text-caption text-destructive">
          {t.groups.totalsFailed(failed)}
        </span>
      ) : answer === null ? (
        <span className="text-2xl font-bold text-foreground">…</span>
      ) : (
        <>
          <TotalsList
            totals={answer.totals.map((x) => ({ ...x, name: "" }))}
            className="text-2xl font-bold"
          />
          {answer.groups.length > 0 && (
            <ul className="flex flex-col gap-1 text-caption">
              {answer.groups.map((g) => (
                <li key={g.key ?? ""} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 wrap-anywhere text-muted-foreground">
                    {parseGroupLabel(g.key, locale, t.groups.noDate)}
                  </span>
                  <TotalsList totals={g.totals.map((x) => ({ ...x, name: "" }))} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <span className="truncate font-mono text-xs text-muted-foreground">{total.query}</span>
    </>
  );
}

/** A live `pad-total` card: one formula over a search, from the server, grouped if it says. */
export function TotalCard({ total, nested = false }: { total: PadTotalData; nested?: boolean }) {
  const { data, failed } = useTotalCard(total);
  return (
    <section
      data-slot="pad-total"
      aria-label={t.components.totalRegion(total.label ?? total.query)}
      className={cn(CARD, !nested && "my-3")}
    >
      <CardBody total={total} answer={data ?? null} failed={failed} />
    </section>
  );
}

/** A `pad-total` on a shared page: the server's figures over shared notes only. */
export function SharedTotalCard({
  total,
  found,
  nested = false,
}: {
  total: PadTotalData;
  found: SharedNote["totals"];
  nested?: boolean;
}) {
  const answer = found?.find((f) => f.key === totalKey(total))?.answer ?? null;
  return (
    <section
      data-slot="pad-total"
      aria-label={t.components.totalRegion(total.label ?? total.query)}
      className={cn(CARD, !nested && "my-3")}
    >
      <CardBody total={total} answer={answer} />
    </section>
  );
}
