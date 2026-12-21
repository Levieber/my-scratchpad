import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { CreatedInvite, InviteSummary } from "@/shared/users";
import { api } from "@/web/lib/api";
import { refusal } from "@/web/lib/failures";
import { t } from "@/web/lib/lang";

const USERS_KEY = ["users"] as const;
const ROLES_KEY = ["roles"] as const;
const INVITES_KEY = ["invites"] as const;

export function useUsersDirectory(enabled: boolean) {
  return useQuery({ queryKey: USERS_KEY, queryFn: () => api.users(), enabled });
}

export function useRoles(enabled: boolean) {
  return useQuery({ queryKey: ROLES_KEY, queryFn: () => api.roles(), enabled });
}

export function useRemoveUser() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removedName, setRemovedName] = useState<string | null>(null);

  const remove = async (id: string, name: string, purge: boolean) => {
    setBusy(true);
    setError(null);
    setRemovedName(null);
    try {
      await api.removeUser(id, purge);
      setRemovedName(name);
      await queryClient.invalidateQueries({ queryKey: USERS_KEY });
    } catch (e) {
      setError(refusal(e) ?? t.shell.notDone);
    } finally {
      setBusy(false);
    }
  };

  return { remove, busy, error, removedName };
}

export function useLeaveAccount() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leave = async (purge: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api.leaveAccount(purge);
      queryClient.clear();
      return true;
    } catch (e) {
      setError(refusal(e) ?? t.shell.notDone);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { leave, busy, error };
}

export function useInvites() {
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revokedNotice, setRevokedNotice] = useState(false);

  const rolesQuery = useQuery({ queryKey: ROLES_KEY, queryFn: () => api.roles() });
  const invitesQuery = useQuery({ queryKey: INVITES_KEY, queryFn: () => api.invites() });

  const createInvite = async (roleId: string) => {
    if (!roleId) return;
    setCreating(true);
    setError(null);
    setCopied(false);
    setRevokedNotice(false);
    try {
      const invite = await api.createInvite(roleId);
      setCreated(invite);
      await queryClient.invalidateQueries({ queryKey: INVITES_KEY });
    } catch (e) {
      setError(refusal(e) ?? t.shell.notDone);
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
      setError(refusal(e) ?? t.shell.notDone);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return {
    roles: rolesQuery.data ?? [],
    invites: invitesQuery.data ?? [],
    loading: invitesQuery.isLoading,
    created,
    copied,
    creating,
    error,
    revokedNotice,
    createInvite,
    revokeInvite,
    copyLink,
  };
}
