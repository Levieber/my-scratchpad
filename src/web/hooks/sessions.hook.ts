import { useMutation, useQuery } from "@tanstack/react-query";

import { api, type Session } from "@/web/lib/api";
import { handle, needsToken } from "@/web/lib/failures";
import { forgetCached } from "@/web/lib/offline-cache";
import { keys, POLL_MS, queryClient } from "@/web/lib/queries";

/** The browsers signed in, and signing one out. */
export function useSessions() {
  const { data } = useQuery({
    queryKey: keys.sessions,
    queryFn: api.sessions,
    refetchInterval: POLL_MS,
  });
  const signOut = useMutation({
    mutationFn: async (session: Session) => {
      if (!session.current) {
        await api.revokeSession(session.id);
        return;
      }
      await api.signOut();
      await forgetCached();
      // What is on screen was read signed in. Edits still waiting stay in the outbox.
      needsToken.set(true);
      void queryClient.resetQueries();
    },
    onError: handle,
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.sessions }),
  });
  return { sessions: data ?? [], signOut: signOut.mutate, busy: signOut.isPending };
}
