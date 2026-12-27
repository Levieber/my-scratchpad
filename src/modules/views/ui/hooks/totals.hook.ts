import { skipToken, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api, explain, isApiError } from "@/app/ui/helpers/api";
import { keys, POLL_MS, SAYS_WHY } from "@/app/ui/helpers/queries";
import {
  inputLine,
  type PadProgressData,
  type PadTotalData,
  progressLines,
} from "@/modules/blocks/domain/components";
import { useNoteInputs } from "@/modules/blocks/ui/components/note-inputs";
import { computingOf, hostFor } from "@/modules/blocks/ui/helpers/computing";
import { inputParams } from "@/modules/formulas/domain/formula";
import { useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { readTotalLines } from "@/modules/views/domain/layouts";
import { sortOfOption, sortText } from "@/modules/views/domain/sorting";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { readGroupBy } from "@/modules/views/ui/helpers/board";
import { en, type Worded } from "@/shared/i18n";
import { dictionary, t } from "@/shared/ui/helpers/lang";

/** Why totals can't be shown: a formula's fault whole in English, as anything written by hand. */
const totalsProblem = (error: Error): Worded =>
  isApiError(error, "invalidFormula")
    ? { text: en.web.groups.totalsFailed(explain(error)), lang: en.lang }
    : { text: t.groups.totalsFailed(explain(error)), lang: dictionary.lang };

/**
 * The totals a view chose (`options.totals`) over every note of its search, not the page shown:
 * the server computes them (formulas/domain/formula.ts), so each client shows the same figures. `grouped`
 * asks for each group's too, for the layouts that group notes by a prefix or by month; a grouping
 * by tags or checklist has only the overall.
 */
export function useViewTotals(grouped: boolean) {
  const { query, options, totals, zone, unscoped } = useLayoutSettings();
  // An embedded view lists its notes in every Space, so its totals count them in every Space too.
  const space = useSearchValue((s) => s.space);
  const scope = unscoped ? null : space;
  const lines = readTotalLines(options.get("totals"));
  // A view in a note is that note's: its totals read the values typed there, and a
  // `history("this", …)` that note.
  const { host, inputs } = useNoteInputs();
  const computing = {
    ...computingOf(options),
    input: inputParams(inputs.map(inputLine)),
    this: hostFor([...lines, ...computingOf(options).formula], host),
  };
  const chosen = sortOfOption(options.get("sort"));
  // Only formulas read the order, so a re-sort of a view without any asks for nothing new.
  const sort = chosen && computing.formula.length > 0 ? sortText(chosen) : undefined;
  const by = grouped ? readGroupBy(options.get("groupBy")) : null;
  const group =
    by?.by === "prefix" ? by.prefix : by?.by === "month" ? `month:${by.property}` : null;
  const { data, error } = useQuery({
    queryKey: keys.totals(query ?? null, scope, lines, group, zone ?? null, computing, sort),
    queryFn:
      query === undefined
        ? skipToken
        : () => api.totals(query, scope, lines, group, zone, computing, sort),
    enabled: totals === undefined && query !== undefined && lines.length > 0,
    refetchInterval: POLL_MS,
    meta: SAYS_WHY,
  });
  // A place that was given its totals (a shared page) never asks.
  const answer = totals === undefined ? data : totals;
  return {
    overall: answer?.totals ?? [],
    /** A group's totals, by its key (`""` for the notes in none). */
    of: (key: string) => answer?.groups.find((g) => (g.key ?? "") === key)?.totals ?? [],
    failed: error ? totalsProblem(error) : null,
  };
}

/** The lines of a card over its search, from the server, with the values typed into its note. */
function useCardTotals(
  query: string,
  lines: readonly string[],
  group: string | null,
  zone: string | undefined,
) {
  const { host, inputs } = useNoteInputs();
  // The values typed into the note the card is in, which its formulas read by name.
  const computing = {
    formula: [],
    input: inputParams(inputs.map(inputLine)),
    this: hostFor(lines, host),
  };
  const { data, error } = useQuery({
    queryKey: keys.totals(query, null, lines, group, zone ?? null, computing),
    queryFn: () => api.totals(query, null, lines, group, zone, computing),
    refetchInterval: POLL_MS,
    meta: SAYS_WHY,
  });
  return { data, failed: error ? totalsProblem(error) : null };
}

/** What a live `pad-total` card shows: its formula over its search, from the server. */
export const useTotalCard = (card: PadTotalData) =>
  useCardTotals(card.query, [card.total], card.group ?? null, card.tz);

/** What a live `pad-progress` shows: the current value, the target and the percentage. */
export function useProgress(goal: PadProgressData) {
  const lines = useMemo(() => progressLines(goal), [goal]);
  return useCardTotals(goal.query, lines, null, goal.tz);
}
