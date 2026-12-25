import { useQuery } from "@tanstack/react-query";

import { api } from "@/app/ui/helpers/api";
import type { Scope } from "@/modules/access/domain/scopes";
import { authHint } from "@/modules/access/ui/helpers/auth-hint";

export const SESSION_KEY = ["session"] as const;

/** The signed-in user and resolved scopes, when the server uses authentication. */
export function useSessionUser() {
  const enabled = authHint() !== "none";
  const query = useQuery({
    queryKey: SESSION_KEY,
    queryFn: () => api.sessionInfo(),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
  const user = query.data?.user ?? null;
  const hasScope = (scope: Scope) => user !== null && user.scopes.includes(scope);
  return {
    user,
    canReadBackups: hasScope("backups:read:self"),
    canWriteBackups: hasScope("backups:write:all"),
    canReadUsers: hasScope("users:read:all"),
    canRemoveUsers: hasScope("users:remove:all"),
    canResetPasswords: hasScope("users:reset:all"),
    canManageInvites: hasScope("invites:manage:all"),
    isLoading: query.isLoading,
  };
}
