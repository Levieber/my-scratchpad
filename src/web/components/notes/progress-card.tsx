import type { PadProgressData } from "@/shared/components";
import { type FormulaResult, formatResult, type TotalsAnswer } from "@/shared/formula";
import { useNoteInputs } from "@/web/components/notes/note-inputs";
import { useProgress } from "@/web/hooks/totals.hook";
import type { SharedNote } from "@/web/lib/api";
import { locale, t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

const CARD =
  "flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-background px-4 py-3 text-left text-base/normal";

// The three lines `progressLines` asks for, in this order.
const [CURRENT, TARGET, PERCENT] = [0, 1, 2] as const;

const percentOf = (result: FormulaResult | undefined) =>
  result?.type === "number" ? result.number : null;

function GoalBody({
  heading,
  answer,
  failed = null,
}: {
  heading: string;
  answer: TotalsAnswer | null;
  failed?: string | null;
}) {
  const [current, target, percent] = [CURRENT, TARGET, PERCENT].map(
    (i) => answer?.totals[i]?.value,
  );
  const ratio = percentOf(percent);
  // The bar stops at full; the figure beside it keeps saying how far past the target it is.
  const filled = ratio === null ? 0 : Math.min(100, Math.max(0, ratio));
  const shown =
    ratio === null
      ? "—"
      : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(ratio)}%`;
  const figures =
    current && target
      ? t.components.progressOf(formatResult(current, locale), formatResult(target, locale))
      : null;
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
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-base font-semibold tabular-nums wrap-anywhere text-foreground">
              {figures}
            </span>
            <span className="text-2xl font-bold tabular-nums text-foreground">{shown}</span>
          </div>
          <progress
            aria-label={heading}
            max={100}
            {...(ratio !== null && { value: filled })}
            aria-valuetext={ratio === null ? undefined : `${shown}${figures ? `, ${figures}` : ""}`}
            className={cn(
              "h-2 w-full appearance-none overflow-hidden rounded-full bg-muted",
              "[&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:rounded-full",
              ratio !== null && ratio >= 100
                ? "[&::-webkit-progress-value]:bg-success [&::-moz-progress-bar]:bg-success"
                : "[&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary",
            )}
          />
          {ratio === null && (
            <span className="text-caption text-muted-foreground">
              {t.components.progressNoTarget}
            </span>
          )}
        </>
      )}
    </>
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
  const { data, failed } = useProgress(goal, useNoteInputs().inputs);
  return (
    <section
      data-slot="pad-progress"
      aria-label={t.components.progressRegion(goal.label)}
      className={cn(CARD, !nested && "my-3")}
    >
      <GoalBody heading={goal.label} answer={data ?? null} failed={failed} />
    </section>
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
    <section
      data-slot="pad-progress"
      aria-label={t.components.progressRegion(found.label)}
      className={cn(CARD, !nested && "my-3")}
    >
      <GoalBody heading={found.label} answer={found.answer} />
    </section>
  );
}
