import { skipToken, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  inputLine,
  type PadInputData,
  type PadProgressData,
  type PadTotalData,
  progressLines,
} from "@/shared/components";
import { inputParams } from "@/shared/formula";
import { readTotalLines } from "@/shared/layouts";
import { sortOfOption, sortText } from "@/shared/sorting";
import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { useNoteInputs } from "@/web/components/notes/note-inputs";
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
  // A view in a note is that note's: its totals read the values typed there, and a
  // `history("this", …)` that note.
  const { host, inputs } = useNoteInputs();
  const computing = {
    ...computingOf(options),
    input: inputParams(inputs.map(inputLine)),
    this: host,
  };
  const chosen = sortOfOption(options.get("sort"));
  // Only formulas read the order, so a re-sort of a view without any asks for nothing new.
  const sort = chosen && computing.formula.length > 0 ? sortText(chosen) : undefined;
  const by = grouped ? readGroupBy(options.get("groupBy")) : null;
  const group =
    by?.by === "prefix" ? by.prefix : by?.by === "month" ? `month:${by.property}` : null;
  const { data, error } = useQuery({
    queryKey: keys.totals(query ?? "", scope, lines, group, zone ?? null, computing, sort),
    queryFn:
      totals !== undefined || query === undefined || lines.length === 0
        ? skipToken
        : () => api.totals(query, scope, lines, group, zone, computing, sort),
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

/** The lines of a card over its search, from the server, with the values typed into its note. */
function useCardTotals(
  query: string,
  lines: readonly string[],
  group: string | null,
  zone: string | undefined,
  noteInputs: readonly PadInputData[],
) {
  const { host } = useNoteInputs();
  // The values typed into the note the card is in, which its formulas read by name.
  const computing = { formula: [], input: inputParams(noteInputs.map(inputLine)), this: host };
  const { data, error } = useQuery({
    queryKey: keys.totals(query, null, lines, group, zone ?? null, computing),
    queryFn: () => api.totals(query, null, lines, group, zone, computing),
    refetchInterval: POLL_MS,
  });
  return { data, failed: error instanceof Error ? error.message : null };
}

/** What a live `pad-total` card shows: its formula over its search, from the server. */
export const useTotalCard = (card: PadTotalData, noteInputs: readonly PadInputData[] = []) =>
  useCardTotals(card.query, [card.total], card.group ?? null, card.tz, noteInputs);

/** What a live `pad-progress` shows: the current value, the target and the percentage. */
export function useProgress(goal: PadProgressData, noteInputs: readonly PadInputData[] = []) {
  const lines = useMemo(() => progressLines(goal), [goal]);
  return useCardTotals(goal.query, lines, null, goal.tz, noteInputs);
}
