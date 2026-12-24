import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";
import { createElement } from "react";

import { queryClient } from "@/app/ui/helpers/queries";
import type { PageAction } from "@/shared/ui/components/frame/page-actions";
import { t } from "@/shared/ui/helpers/lang";

/**
 * A screen's "Refresh": asks again for what it shows (the keys it names), saying it is working
 * until the answers are in. A read that fails shows the screen's own failed notice.
 */
export function useRefresh(...keys: (readonly unknown[])[]) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    void Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))).finally(
      () => setRefreshing(false),
    );
  };
  const action: PageAction = {
    value: "refresh",
    label: t.common.refresh,
    icon: createElement(RefreshCwIcon),
    plainIcon: true,
    pending: refreshing,
  };
  return { action, refresh };
}
