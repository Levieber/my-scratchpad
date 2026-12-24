import type { SharedNote } from "@/app/ui/helpers/api";
import {
  formulaOf,
  type PadProgressData,
  PROGRESS_TOTALS,
} from "@/modules/blocks/domain/components";
import { Refused } from "@/modules/blocks/ui/components/card-said";
import { CARD_SURFACE } from "@/modules/blocks/ui/components/card-surface";
import {
  formatResult,
  type FormulaResult,
  type TotalsAnswer,
} from "@/modules/formulas/domain/formula";
import { useProgress } from "@/modules/views/ui/hooks/totals.hook";
import type { Worded } from "@/shared/i18n";
import { locale, t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

const CARD = cn(CARD_SURFACE, "flex-col gap-2 text-left");

const figure = (result: FormulaResult | undefined) => (result ? formatResult(result, locale) : "—");

/** What a goal's answer shows: both values, the percentage and how full the bar is. */
function readAnswer(answer: TotalsAnswer, unit: string | undefined) {
  const value = (name: string) => answer.totals.find((x) => x.name === name)?.value;
  const ratio = value(PROGRESS_TOTALS.percent);
  const percent = ratio?.type === "number" ? ratio.number : null;
  return {
    now: figure(value(PROGRESS_TOTALS.current)),
    goal: [figure(value(PROGRESS_TOTALS.target)), unit].filter(Boolean).join(" "),
    shown:
      percent === null
        ? "—"
        : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(percent)}%`,
    // The bar stops at full; the figure keeps saying how far past the target it is.
    filled: percent === null ? 0 : Math.min(100, Math.max(0, percent)),
    done: percent !== null && percent >= 100,
  };
}

function GoalCard({
  label,
  detail,
  unit,
  answer,
  failed = null,
  nested,
}: {
  label: string;
  /** The formula and search it reads, for the owner; a visitor isn't shown them. */
  detail: string | null;
  unit: string | undefined;
  /** The answer to `progressLines`: the current value, the target and their percentage. */
  answer: TotalsAnswer | null;
  failed?: Worded | null;
  nested: boolean;
}) {
  const view = answer && readAnswer(answer, unit);
  return (
    <section
      data-slot="pad-progress"
      aria-label={t.components.progressRegion(label)}
      className={cn(CARD, !nested && "my-3")}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-title font-semibold text-foreground wrap-anywhere">{label}</span>
          {detail !== null && (
            <span className="font-mono text-xs wrap-anywhere text-muted-foreground">{detail}</span>
          )}
        </div>
        {view && (
          <div className="flex flex-col items-end text-right tabular-nums">
            <span className="text-title font-semibold wrap-anywhere text-foreground">
              {view.now} <span className="font-normal text-muted-foreground">/ {view.goal}</span>
            </span>
            <span className="text-caption font-semibold text-primary">{view.shown}</span>
          </div>
        )}
      </div>
      {failed ? (
        <Refused failed={failed} />
      ) : (
        <progress
          aria-label={label}
          max={100}
          value={view?.filled}
          aria-valuetext={
            view ? t.components.progressOf(view.now, view.goal, view.shown) : undefined
          }
          className={cn(
            "h-2 w-full appearance-none overflow-hidden rounded-full bg-muted",
            "[&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:rounded-full",
            "[&::-webkit-progress-value]:bg-current [&::-moz-progress-bar]:bg-current",
            view?.done ? "text-success" : "text-primary",
          )}
        />
      )}
    </section>
  );
}

/** A live `pad-progress`: a current total against a target, the figures from the server. */
export function ProgressCard({
  goal,
  nested = false,
}: {
  goal: PadProgressData;
  nested?: boolean;
}) {
  const { data, failed } = useProgress(goal);
  return (
    <GoalCard
      label={goal.label}
      detail={`${formulaOf(goal.current)} · ${goal.query}`}
      unit={goal.unit}
      answer={data ?? null}
      failed={failed}
      nested={nested}
    />
  );
}

/** A `pad-progress` on a shared page: the server's figures over shared notes only, by its `ref`. */
export function SharedProgressCard({
  found,
  nested = false,
}: {
  found: NonNullable<SharedNote["progress"]>[number];
  nested?: boolean;
}) {
  return (
    <GoalCard
      label={found.label}
      detail={null}
      unit={found.unit}
      answer={found.answer}
      nested={nested}
    />
  );
}
