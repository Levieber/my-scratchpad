// Shared backup DTOs used by the server, CLI, and PWA.

export type Backup = {
  name: string;
  taken_at: string;
  bytes: number;
};

export type BackupList = {
  enabled: boolean;
  every_hours: number;
  keep: string;
  backups: Backup[];
};

/** Aggregate summary returned by `POST /api/backups` so callers never learn other users' details. */
export type BackupRunResult = {
  taken_at: string;
  count: number;
  bytes: number;
  pruned: number;
};
