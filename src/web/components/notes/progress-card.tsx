import { type PadProgressData } from "@/shared/components";
import { formatResult, type FormulaResult, parseTotal, type TotalsAnswer } from "@/shared/formula";
import { useNoteInputs } from "@/web/components/notes/note-inputs";
import { useProgress } from "@/web/hooks/totals.hook";
import type { SharedNote } from "@/web/lib/api";
import { locale, t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

const CARD =
  "flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-background px-4 py-3 text-left text-base/normal";

const numberOf = (result: FormulaResult | undefined) =>
  result?.type === "number" ? result.number : null;

function GoalBody({
  heading,
  detail,
  answer,
  failed = null,
}: {
  heading: string;
  /** The formula and search it reads, for the owner; a visitor isn't shown them. */
  detail: string | null;
  /** The answer to `progressLines`: the current value, the target and their percentage. */
  answer: TotalsAnswer | null;
  failed?: string | null;
}) {
  const [current, target, percent] = answer?.totals.map((x) => x.value) ?? [];
  const ratio = numberOf(percent);
  // The bar stops at full; the figure keeps saying how far past the target it is.
  const filled = ratio === null ? 0 : Math.min(100, Math.max(0, ratio));
  const shown =
    ratio === null
      ? "—"
      : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(ratio)}%`;
  const figure = (r: FormulaResult | undefined) => (r ? formatResult(r, locale) : "—");
  const [now, goal] = [figure(current), figure(target)] as const;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-title font-semibold text-foreground wrap-anywhere">{heading}</span>
          {detail !== null && (
            <span className="font-mono text-xs wrap-anywhere text-muted-foreground">{detail}</span>
          )}
        </div>
        {answer !== null && (
          <div className="flex flex-col items-end text-right tabular-nums">
            <span className="text-title font-semibold wrap-anywhere text-foreground">
              {now} <span className="font-normal text-muted-foreground">/ {goal}</span>
            </span>
            <span className="text-caption font-semibold text-primary">{shown}</span>
          </div>
        )}
      </div>
      {failed ? (
        <span role="alert" className="text-caption text-destructive">
          {t.groups.totalsFailed(failed)}
        </span>
      ) : (
        <progress
          aria-label={heading}
          max={100}
          {...(ratio !== null && { value: filled })}
          aria-valuetext={answer === null ? undefined : t.components.progressOf(now, goal, shown)}
          className={cn(
            "h-2 w-full appearance-none overflow-hidden rounded-full bg-muted",
            "[&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:rounded-full",
            ratio !== null && ratio >= 100
              ? "[&::-webkit-progress-value]:bg-success [&::-moz-progress-bar]:bg-success"
              : "[&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary",
          )}
        />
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
      <GoalBody
        heading={goal.label}
        detail={`${parseTotal(goal.current).source.trim()} · ${goal.query}`}
        answer={data ?? null}
        failed={failed}
      />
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
      <GoalBody heading={found.label} detail={null} answer={found.answer} />
    </section>
  );
}
