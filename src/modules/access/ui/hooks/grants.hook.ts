import { useMutation, useQuery } from "@tanstack/react-query";

import { isRefusal, api } from "@/app/ui/helpers/api";
import { handle, thenRead } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import type { ConnectedApp } from "@/modules/access/domain/oauth";
import { authHint } from "@/modules/access/ui/helpers/auth-hint";
import { t } from "@/shared/ui/helpers/lang";

/** The apps signed in with OAuth, and disconnecting one. */
export function useGrants() {
  // A server that asks for no token has no apps to list.
  const open = authHint() === "none";
  const { data, error } = useQuery({
    queryKey: keys.grants,
    queryFn: api.grants,
    refetchInterval: POLL_MS,
    enabled: !open,
  });
  const disconnect = useMutation({
    mutationFn: (app: ConnectedApp) => api.revokeGrant(app.id),
    onError: handle,
    onSettled: thenRead(
      () => queryClient.invalidateQueries({ queryKey: keys.grants }),
      (app: ConnectedApp) => {
        const listed = queryClient.getQueryData<ConnectedApp[]>(keys.grants);
        if (!listed) return undefined;
        return listed.some((g) => g.id === app.id) ? false : t.settings.disconnected(app.name);
      },
    ),
  });
  // A refusal of the request (a 4xx) is toasted, not a failure to tell: nothing is on its way.
  const refused = isRefusal(error);
  return {
    apps: data ?? [],
    loading: data === undefined && !open && !refused,
    open,
    // One at a time: a second click while one is on its way sends nothing.
    disconnect: (app: ConnectedApp) => {
      if (!disconnect.isPending) disconnect.mutate(app);
    },
    busy: disconnect.isPending,
    disconnecting: disconnect.isPending ? disconnect.variables : undefined,
  };
}
