import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { BackupRunResult } from "@/shared/backups";
import { api } from "@/web/lib/api";
import { refusal } from "@/web/lib/failures";
import { t } from "@/web/lib/lang";

const BACKUPS_KEY = ["backups"] as const;

export function useBackups(enabled: boolean) {
  const client = useQueryClient();
  const [lastRun, setLastRun] = useState<BackupRunResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: BACKUPS_KEY,
    queryFn: () => api.backups(),
    enabled,
    retry: false,
  });

  const trigger = useMutation({
    mutationFn: () => api.runBackup(),
    onMutate: () => {
      setRunError(null);
      setLastRun(null);
    },
    onSuccess: (result) => {
      setLastRun(result);
      void client.invalidateQueries({ queryKey: BACKUPS_KEY });
    },
    onError: (e) => {
      const msg = refusal(e);
      setRunError(msg || t.shell.notDone);
    },
  });

  return {
    data: query.data,
    loading: query.isLoading,
    error: query.error ? refusal(query.error) : null,
    triggering: trigger.isPending,
    lastRun,
    runError,
    runBackup: () => trigger.mutate(),
  };
}
