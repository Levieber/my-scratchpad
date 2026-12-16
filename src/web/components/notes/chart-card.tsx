import { chartOfHistory, chartOfTotals } from "@/shared/chart";
import type { PadChartData } from "@/shared/components";
import { HISTORY_LIMITS } from "@/shared/property-history";
import { ChartCard } from "@/web/components/notes/chart-view";
import { useNoteInputs } from "@/web/components/notes/note-inputs";
import { usePropertyHistory } from "@/web/hooks/property-history.hook";
import { useTotalCard } from "@/web/hooks/totals.hook";
import type { SharedNote } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { propertyLabel } from "@/web/lib/view-properties";

type Of<S extends PadChartData["source"]> = Extract<PadChartData, { source: S }>;

const Failed = ({ children }: { children: string }) => (
  <span role="alert" className="text-caption wrap-anywhere text-destructive">
    {children}
  </span>
);

function TotalsChart({ chart, nested }: { chart: Of<"totals">; nested: boolean }) {
  const { data, failed } = useTotalCard(chart, useNoteInputs().inputs);
  return (
    <ChartCard
      heading={chart.label ?? data?.totals[0]?.name ?? chart.total}
      kind={chart.kind}
      axis="groups"
      data={data ? chartOfTotals(data) : null}
      said={failed && <Failed>{t.groups.totalsFailed(failed)}</Failed>}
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
  const { found, failed } = usePropertyHistory(
    { ...chart, order: "desc", limit: HISTORY_LIMITS.most },
    host,
  );
  const unnamed = found?.unnamed;
  const problem = unnamed
    ? unnamed === "ambiguous"
      ? t.components.historyAmbiguous(chart.from)
      : t.components.historyNoNote(chart.from)
    : failed && t.components.historyFailed(failed);
  return (
    <ChartCard
      heading={chart.label ?? propertyLabel(chart.property)}
      kind={chart.kind}
      axis="dates"
      data={found?.rows ? chartOfHistory(found.rows) : null}
      said={problem && <Failed>{problem}</Failed>}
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
      said={
        found.rows === null && (
          <span className="text-caption text-muted-foreground">
            {t.components.historyNotShared}
          </span>
        )
      }
      nested={nested}
    />
  );
}
