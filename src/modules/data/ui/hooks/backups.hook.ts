import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { api, explain } from "@/app/ui/helpers/api";
import { refusal } from "@/app/ui/helpers/failures";
import type { BackupRunResult } from "@/modules/data/domain/backups";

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
    onError: (e) => setRunError(refusal(e)),
  });

  return {
    data: query.data,
    loading: query.isLoading,
    error: query.error ? explain(query.error) : null,
    triggering: trigger.isPending,
    lastRun,
    runError,
    runBackup: () => trigger.mutate(),
  };
}
