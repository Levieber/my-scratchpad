// Shared backup DTOs used by the server, CLI, and PWA, and how long backups are kept.

const DAY = 24 * 60 * 60 * 1000;

/** Every backup is kept for this many days. */
export const ALL_KEPT_DAYS = 7;
/** Then the newest of each day until this many, and of each month after that. */
export const DAILY_KEPT_DAYS = 60;

export type Kept = "all" | "daily" | "monthly";

/** Which part of the rule a backup of `takenAt` is under at `now`. */
export function keptAs(takenAt: string, now: number): Kept {
  const age = now - Date.parse(takenAt);
  if (age <= ALL_KEPT_DAYS * DAY) return "all";
  return age <= DAILY_KEPT_DAYS * DAY ? "daily" : "monthly";
}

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
