import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { api } from "@/app/ui/helpers/api";
import { refusal } from "@/app/ui/helpers/failures";
import { keys } from "@/app/ui/helpers/queries";
import type { CreatedInvite, CreatedReset, InviteSummary } from "@/modules/access/domain/schemas";
import { t } from "@/shared/ui/helpers/lang";

const USERS_KEY = ["users"] as const;
const ROLES_KEY = ["roles"] as const;
const INVITES_KEY = ["invites"] as const;

export function useUsersDirectory(enabled: boolean) {
  return useQuery({ queryKey: USERS_KEY, queryFn: () => api.users(), enabled });
}

/** Under the directory's key, so what changes who is a member refreshes both lists. */
export function useRemovedUsers(enabled: boolean) {
  return useQuery({
    queryKey: [...USERS_KEY, "removed"],
    queryFn: () => api.removedUsers(),
    enabled,
  });
}

export function useRestoreUser() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const restore = async (id: string, name: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.restoreUser(id);
      toast.success(t.users.restoredUser(name));
    } catch (e) {
      setError(refusal(e));
    } finally {
      // A refusal may mean the account was erased or restored meanwhile.
      await queryClient.invalidateQueries({ queryKey: USERS_KEY });
      setBusy(false);
    }
  };

  return { restore, busy, error };
}

/** Under the directory's key: removing an account ends its link too. */
const RESETS_KEY = [...USERS_KEY, "resets"] as const;

export function useOpenResets(enabled: boolean) {
  return useQuery({ queryKey: RESETS_KEY, queryFn: () => api.resets(), enabled });
}

export function useRevokeReset() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const revoke = async (id: string, name: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.revokeReset(id);
      toast.success(t.users.resetRevoked(name));
      return true;
    } catch (e) {
      setError(refusal(e));
      return false;
    } finally {
      // A refusal may mean the link was used or replaced meanwhile.
      await queryClient.invalidateQueries({ queryKey: RESETS_KEY });
      setBusy(false);
    }
  };

  return { revoke, busy, error };
}

/** Makes a reset link for someone who can't sign in; kept only while the page is open. */
export function useCreateReset() {
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<{ id: string; name: string; reset: CreatedReset } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (id: string, name: string) => {
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      setCreated({ id, name, reset: await api.createReset(id) });
      await queryClient.invalidateQueries({ queryKey: RESETS_KEY });
    } catch (e) {
      setError(refusal(e));
    } finally {
      setBusy(false);
    }
  };

  /** Stops showing the account's link, which no longer works. */
  const forget = (id: string) => setCreated((shown) => (shown?.id === id ? null : shown));

  return { create, created, forget, busy, error };
}

export function useRoles(enabled: boolean) {
  return useQuery({ queryKey: ROLES_KEY, queryFn: () => api.roles(), enabled });
}

export function useRemoveUser() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async (id: string, name: string, purge: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api.removeUser(id, purge);
      toast.success(t.users.removedUser(name));
      await queryClient.invalidateQueries({ queryKey: USERS_KEY });
    } catch (e) {
      setError(refusal(e));
    } finally {
      setBusy(false);
    }
  };

  return { remove, busy, error };
}

/** Changes the signed-in person's password, which signs their other browsers out. */
export function useChangePassword() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (current: string, next: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.changePassword(current, next);
      toast.success(t.settings.passwordChanged);
      void queryClient.invalidateQueries({ queryKey: keys.sessions });
      return true;
    } catch (e) {
      setError(refusal(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { change, busy, error };
}

export function useLeaveAccount() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leave = async (password: string, purge: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api.leaveAccount(password, purge);
      queryClient.clear();
      return true;
    } catch (e) {
      setError(refusal(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { leave, busy, error, clear: () => setError(null) };
}

export function useInvites() {
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revokedNotice, setRevokedNotice] = useState(false);

  const rolesQuery = useQuery({ queryKey: ROLES_KEY, queryFn: () => api.roles() });
  const invitesQuery = useQuery({ queryKey: INVITES_KEY, queryFn: () => api.invites() });

  const createInvite = async (roleId: string) => {
    if (!roleId) return;
    setCreating(true);
    setError(null);
    setRevokedNotice(false);
    try {
      const invite = await api.createInvite(roleId);
      setCreated(invite);
      await queryClient.invalidateQueries({ queryKey: INVITES_KEY });
    } catch (e) {
      setError(refusal(e));
    } finally {
      setCreating(false);
    }
  };

  const revokeInvite = async (invite: InviteSummary) => {
    setError(null);
    setRevokedNotice(false);
    try {
      await api.revokeInvite(invite.id);
      if (created?.id === invite.id) setCreated(null);
      setRevokedNotice(true);
      await queryClient.invalidateQueries({ queryKey: INVITES_KEY });
    } catch (e) {
      setError(refusal(e));
    }
  };

  return {
    roles: rolesQuery.data ?? [],
    invites: invitesQuery.data ?? [],
    loading: invitesQuery.isLoading,
    created,
    creating,
    error,
    revokedNotice,
    createInvite,
    revokeInvite,
  };
}
