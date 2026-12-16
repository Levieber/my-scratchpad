import { skipToken, useQuery } from "@tanstack/react-query";

import {
  inputLine,
  type PadInputData,
  type PadProgressData,
  type PadTotalData,
  progressLines,
} from "@/shared/components";
import { inputParams } from "@/shared/formula";
import { readTotalLines } from "@/shared/layouts";
import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { useSearch } from "@/web/hooks/search.hook";
import { api } from "@/web/lib/api";
import { readGroupBy } from "@/web/lib/board";
import { computingOf } from "@/web/lib/computing";
import { keys, POLL_MS } from "@/web/lib/queries";

/**
 * The totals a view chose (`options.totals`) over every note of its search, not the page shown:
 * the server computes them (shared/formula.ts), so each client shows the same figures. `grouped`
 * asks for each group's too, for the layouts that group notes by a prefix or by month; a grouping
 * by tags or checklist has only the overall.
 */
export function useViewTotals(grouped: boolean) {
  const { query, options, totals, zone, unscoped } = useLayoutSettings();
  // An embedded view lists its notes in every Space, so its totals count them in every Space too.
  const space = useSearch().space;
  const scope = unscoped ? null : space;
  const lines = readTotalLines(options.get("totals"));
  const computing = computingOf(options);
  const by = grouped ? readGroupBy(options.get("groupBy")) : null;
  const group =
    by?.by === "prefix" ? by.prefix : by?.by === "month" ? `month:${by.property}` : null;
  const { data, error } = useQuery({
    queryKey: keys.totals(query ?? "", scope, lines, group, zone ?? null, computing),
    queryFn:
      totals !== undefined || query === undefined || lines.length === 0
        ? skipToken
        : () => api.totals(query, scope, lines, group, zone, computing),
    refetchInterval: POLL_MS,
  });
  // A place that was given its totals (a shared page) never asks.
  const answer = totals === undefined ? data : totals;
  return {
    overall: answer?.totals ?? [],
    /** A group's totals, by its key (`""` for the notes in none). */
    of: (key: string) => answer?.groups.find((g) => (g.key ?? "") === key)?.totals ?? [],
    failed: error instanceof Error ? error.message : null,
  };
}

/** What a live `pad-total` card shows: its formula over its search, from the server. */
export function useTotalCard(card: PadTotalData, noteInputs: readonly PadInputData[] = []) {
  // The values typed into the note the card is in, which its formula reads by name.
  const computing = { formula: [], input: inputParams(noteInputs.map(inputLine)) };
  const { data, error } = useQuery({
    queryKey: keys.totals(
      card.query,
      null,
      [card.total],
      card.group ?? null,
      card.tz ?? null,
      computing,
    ),
    queryFn: () =>
      api.totals(card.query, null, [card.total], card.group ?? null, card.tz, computing),
    refetchInterval: POLL_MS,
  });
  return { data, failed: error instanceof Error ? error.message : null };
}

/** What a live `pad-progress` shows: the current value, the target and the percentage, from the server. */
export function useProgress(goal: PadProgressData, noteInputs: readonly PadInputData[] = []) {
  const lines = progressLines(goal);
  const computing = { formula: [], input: inputParams(noteInputs.map(inputLine)) };
  const { data, error } = useQuery({
    queryKey: keys.totals(goal.query, null, lines, null, goal.tz ?? null, computing),
    queryFn: () => api.totals(goal.query, null, lines, null, goal.tz, computing),
    refetchInterval: POLL_MS,
  });
  return { data, failed: error instanceof Error ? error.message : null };
}
