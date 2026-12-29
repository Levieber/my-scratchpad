import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/app/ui/helpers/api";
import { refusal } from "@/app/ui/helpers/failures";
import type { CreateTokenInput, CreatedToken, TokenSummary } from "@/modules/access/domain/schemas";
import { authHint } from "@/modules/access/ui/helpers/auth-hint";

const TOKENS_KEY = ["tokens"] as const;

export function useTokens() {
  const queryClient = useQueryClient();
  const open = authHint() === "none";
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<TokenSummary | null>(null);
  const [revokedName, setRevokedName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: TOKENS_KEY,
    queryFn: () => api.tokens(),
    enabled: !open,
  });

  const create = async (input: CreateTokenInput) => {
    setCreating(true);
    setError(null);
    setCopied(false);
    setRevokedName(null);
    try {
      const made = await api.createToken(input);
      setCreated(made);
      await queryClient.invalidateQueries({ queryKey: TOKENS_KEY });
      return true;
    } catch (e) {
      setError(refusal(e));
      return false;
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (tok: TokenSummary) => {
    setRevoking(tok);
    setError(null);
    setRevokedName(null);
    try {
      await api.revokeToken(tok.id);
      if (created?.id === tok.id) setCreated(null);
      setRevokedName(tok.name);
      await queryClient.invalidateQueries({ queryKey: TOKENS_KEY });
    } catch (e) {
      setError(refusal(e));
    } finally {
      setRevoking(null);
    }
  };

  const copyToken = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return {
    tokens: query.data ?? [],
    loading: !open && query.isLoading,
    open,
    created,
    copied,
    creating,
    revoking,
    revokedName,
    error,
    clearError: () => setError(null),
    create,
    revoke,
    copyToken,
  };
}
