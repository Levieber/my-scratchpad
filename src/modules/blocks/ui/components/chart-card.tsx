import type { SharedNote } from "@/app/ui/helpers/api";
import { chartOfHistory, chartOfTotals } from "@/modules/blocks/domain/chart";
import type { PadChartData } from "@/modules/blocks/domain/components";
import { Failed, NotShared } from "@/modules/blocks/ui/components/card-said";
import { ChartCard } from "@/modules/blocks/ui/components/chart-view";
import { HISTORY_LIMITS } from "@/modules/properties/domain/property-history";
import { usePropertyHistory } from "@/modules/properties/ui/hooks/property-history.hook";
import { propertyLabel } from "@/modules/views/ui/helpers/view-properties";
import { useTotalCard } from "@/modules/views/ui/hooks/totals.hook";
import { wholeId } from "@/shared/ui/helpers/whole-id";

type Of<S extends PadChartData["source"]> = Extract<PadChartData, { source: S }>;

function TotalsChart({ chart, nested }: { chart: Of<"totals">; nested: boolean }) {
  const { data, failed } = useTotalCard(chart);
  return (
    <ChartCard
      heading={chart.label ?? data?.totals[0]?.name ?? chart.total}
      kind={chart.kind}
      axis="groups"
      data={data ? chartOfTotals(data) : null}
      said={
        failed && (
          <Failed>
            <span lang={failed.lang}>{failed.text}</span>
          </Failed>
        )
      }
      nested={nested}
    />
  );
}

function HistoryChart({
  chart,
  host,
  nested,
}: {
  chart: Of<"history">;
  host: string;
  nested: boolean;
}) {
  // The latest changes, as many as the API gives.
  const { found, problem } = usePropertyHistory(
    { ...chart, order: "desc", limit: HISTORY_LIMITS.most },
    host,
  );
  return (
    <ChartCard
      heading={chart.label ?? propertyLabel(chart.property)}
      kind={chart.kind}
      axis="dates"
      data={found?.rows ? chartOfHistory(found.rows) : null}
      said={problem && <Failed>{wholeId(problem)}</Failed>}
      nested={nested}
    />
  );
}

/** A live `pad-chart`, over a total's groups or a property's history (of `host` unless it says). */
export function LiveChartCard({
  chart,
  host,
  nested = false,
}: {
  chart: PadChartData;
  host: string;
  nested?: boolean;
}) {
  return chart.source === "totals" ? (
    <TotalsChart chart={chart} nested={nested} />
  ) : (
    <HistoryChart chart={chart} host={host} nested={nested} />
  );
}

/** A `pad-chart` on a shared page: what the server sends of shared notes, by its `ref`. */
export function SharedChartCard({
  found,
  nested = false,
}: {
  found: NonNullable<SharedNote["charts"]>[number];
  nested?: boolean;
}) {
  const history = found.rows !== undefined;
  return (
    <ChartCard
      heading={found.label ?? ""}
      kind={found.kind}
      axis={history ? "dates" : "groups"}
      data={
        history
          ? found.rows && chartOfHistory(found.rows)
          : found.answer
            ? chartOfTotals(found.answer)
            : { keys: [], series: [] }
      }
      said={found.rows === null && <NotShared />}
      nested={nested}
    />
  );
}
