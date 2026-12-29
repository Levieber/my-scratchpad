// The backups by the day they were taken, as the person's own clock has it.
import { type Backup, type Kept, keptAs } from "@/modules/data/domain/backups";
import { formatIso } from "@/shared/ui/helpers/calendar";
import { locale, t } from "@/shared/ui/helpers/lang";

export type BackupDay = { day: string; backups: [Backup, ...Backup[]] };

/** The day of `at`, or now, here, as `YYYY-MM-DD`: near midnight it isn't the one in UTC. */
export function localDay(at: string | number = Date.now()) {
  const date = new Date(at);
  return formatIso(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** `backups`, newest first, in their days. A day without one isn't there. */
export function byDay(backups: readonly Backup[]): BackupDay[] {
  const days: BackupDay[] = [];
  for (const backup of backups) {
    const day = localDay(backup.taken_at);
    const last = days.at(-1);
    if (last?.day === day) last.backups.push(backup);
    else days.push({ day, backups: [backup] });
  }
  return days;
}

/** Which part of the keeping rule each of `days` is under, by its newest backup. */
export const rulesOf = (days: readonly BackupDay[], now = Date.now()): Kept[] =>
  days.map(({ backups: [newest] }) => keptAs(newest.taken_at, now));

/** Where a page about `day` starts in `days`: at it, or at the closest one after it. */
export function startAt(days: readonly BackupDay[], day: string) {
  const at = days.findIndex((d) => d.day <= day);
  if (at === -1) return Math.max(0, days.length - 1);
  return days[at]?.day === day ? at : Math.max(0, at - 1);
}

const dayFormat = (options: Intl.DateTimeFormatOptions) => (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", ...options });

export const shortDay = dayFormat({ month: "short", day: "numeric" });

const weekday = dayFormat({ weekday: "short", month: "short", day: "numeric" });
const withYear = dayFormat({ weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** What a row calls its day: today, or its date, with the year when it isn't this one. */
export function dayName(day: string, today = localDay()) {
  if (day === today) return t.backups.today;
  return day.slice(0, 4) === today.slice(0, 4) ? weekday(day) : withYear(day);
}

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(locale, { timeStyle: "short" });
