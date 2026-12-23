import type { PadTotalData } from "@/shared/components";
import { type TotalsAnswer } from "@/shared/formula";
import type { Worded } from "@/shared/i18n";
import { CARD_SURFACE } from "@/web/components/notes/card-surface";
import { TotalsList } from "@/web/components/notes/totals-line";
import { Loading } from "@/web/components/shell/loading";
import { useTotalCard } from "@/web/hooks/totals.hook";
import type { SharedNote } from "@/web/lib/api";
import { locale, t } from "@/web/lib/lang";
import { parseGroupLabel } from "@/web/lib/total-groups";
import { cn } from "@/web/lib/utils";
import { wholeId } from "@/web/lib/whole-id";

const CARD = cn(CARD_SURFACE, "flex-col gap-1.5 text-left");

function CardBody({
  heading,
  query,
  answer,
  failed = null,
}: {
  heading: string;
  /** The search it counts over; a visitor isn't shown it. */
  query: string | null;
  answer: TotalsAnswer | null;
  failed?: Worded | null;
}) {
  return (
    <>
      <span className="truncate text-label font-semibold tracking-wider text-muted-foreground uppercase">
        {heading}
      </span>
      {failed ? (
        <span role="alert" className="text-caption text-destructive">
          <span lang={failed.lang}>{wholeId(failed.text)}</span>
        </span>
      ) : answer === null && query === null ? (
        // A shared page's figures come with the page: none here means none is on its way.
        <span className="text-2xl font-bold text-foreground">—</span>
      ) : answer === null ? (
        <Loading shape="figure" />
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
                    {parseGroupLabel(
                      g.key,
                      locale,
                      answer.by === "month" ? t.groups.noDate : t.groups.noGroup,
                    )}
                  </span>
                  <TotalsList totals={g.totals.map((x) => ({ ...x, name: "" }))} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {query !== null && (
        <span className="truncate font-mono text-xs text-muted-foreground">{query}</span>
      )}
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
      <CardBody
        heading={total.label ?? data?.totals[0]?.name ?? total.total}
        query={total.query}
        answer={data ?? null}
        failed={failed}
      />
    </section>
  );
}

/** A `pad-total` on a shared page: the server's figures over shared notes only, by its `ref`. */
export function SharedTotalCard({
  found,
  nested = false,
}: {
  found: NonNullable<SharedNote["totals"]>[number] | undefined;
  nested?: boolean;
}) {
  const heading = found?.label ?? found?.answer?.totals[0]?.name ?? "";
  return (
    <section
      data-slot="pad-total"
      aria-label={t.components.totalRegion(heading)}
      className={cn(CARD, !nested && "my-3")}
    >
      <CardBody heading={heading} query={null} answer={found?.answer ?? null} />
    </section>
  );
}
