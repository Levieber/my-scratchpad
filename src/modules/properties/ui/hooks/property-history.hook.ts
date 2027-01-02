import { useQuery } from "@tanstack/react-query";

import { api, explain, isRefusal, type PropertyChange } from "@/app/ui/helpers/api";
import { keys, POLL_MS, SAYS_WHY } from "@/app/ui/helpers/queries";
import { timeZone } from "@/app/ui/helpers/time-zone";
import type { PadHistoryData } from "@/modules/blocks/domain/components";
import { namedPage } from "@/modules/blocks/ui/hooks/form.hook";
import { outbox } from "@/modules/offline/ui/helpers/storage";
import { t } from "@/shared/ui/helpers/lang";

export type FoundHistory =
  | { rows: PropertyChange[]; unnamed?: undefined }
  /** Its `from` names no note, or more than one. */
  | { rows?: undefined; unnamed: "ambiguous" | "none" };

async function read(block: PadHistoryData, host: string): Promise<FoundHistory> {
  const page = await namedPage(block.from, host);
  if (!page.ok) return { unnamed: page.reason };
  const { property, date, since, until, author, order, limit, tz } = block;
  try {
    const rows = await api.propertyHistory(page.id, property, {
      date,
      since,
      until,
      author,
      order,
      limit,
      tz: tz ?? timeZone(),
    });
    return { rows };
  } catch (error) {
    // A note that isn't on the server yet has no history there.
    if ((block.from === "this" || outbox.get(page.id)) && isRefusal(error) && error.status === 404)
      return { rows: [] };
    throw error;
  }
}

/** What a live `pad-history` shows: the changes of its property, read again as the note changes. */
export function usePropertyHistory(block: PadHistoryData, host: string) {
  const { data, error } = useQuery({
    queryKey: keys.propertyHistory(host, block),
    queryFn: () => read(block, host),
    refetchInterval: POLL_MS,
    meta: SAYS_WHY,
  });
  const unnamed = data?.unnamed;
  const problem = unnamed
    ? unnamed === "ambiguous"
      ? t.components.historyAmbiguous(block.from)
      : t.components.historyNoNote(block.from)
    : error
      ? t.components.historyFailed(explain(error))
      : null;
  return { found: data, problem };
}
