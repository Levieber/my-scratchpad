import { useQuery } from "@tanstack/react-query";

import { api } from "@/web/lib/api";
import { keys, POLL_MS } from "@/web/lib/queries";

/** Who wrote: anyone, the person (`human`), or any agent. */
export type Who = "everyone" | "human" | "agent";

/**
 * The newest `limit` writes by `who`, only those not reviewed yet with `toReview`. Polled, as
 * agents write while it is open; the last page stays shown while the next filter loads.
 */
export const useActivity = (who: Who, toReview: boolean, limit: number) =>
  useQuery({
    queryKey: [...keys.activity(who, String(toReview)), limit],
    queryFn: () =>
      api.activity({
        ...(who !== "everyone" && { author: who }),
        ...(toReview && { reviewed: false }),
        limit,
      }),
    refetchInterval: POLL_MS,
    placeholderData: (previous) => previous,
  }).data;
