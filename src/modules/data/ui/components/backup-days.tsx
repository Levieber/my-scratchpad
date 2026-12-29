import { CalendarXIcon, ChevronDownIcon, DownloadIcon } from "lucide-react";
import { Fragment, useState } from "react";

import { timeZone } from "@/app/ui/helpers/time-zone";
import {
  ALL_KEPT_DAYS,
  type Backup,
  DAILY_KEPT_DAYS,
  type Kept,
} from "@/modules/data/domain/backups";
import { BackupPages } from "@/modules/data/ui/components/backup-pages";
import {
  type BackupDay,
  byDay,
  dayName,
  inUtc,
  rulesOf,
  startAt,
  timeIn,
} from "@/modules/data/ui/helpers/backup-days";
import { formatBytes } from "@/shared/domain/format-bytes";
import { today } from "@/shared/domain/time-zone";
import { Button } from "@/shared/ui/components/controls/button";
import { DateField } from "@/shared/ui/components/controls/date-field";
import { Notice } from "@/shared/ui/components/messages/notice";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/components/overlays/menu";
import { formatLongDate } from "@/shared/ui/helpers/calendar";
import { locale, t } from "@/shared/ui/helpers/lang";

/** How many days a page of the list has. */
const DAYS = 7;

const fileOf = ({ name }: Backup) => ({
  href: `/api/backups/${encodeURIComponent(name)}`,
  download: name,
});

/** When the server took it, under the person's own time. */
function ServerTime({ backup }: { backup: Backup }) {
  const time = inUtc(timeZone(), backup.taken_at);
  return time && <span className="text-xs text-muted-foreground tabular-nums">{time}</span>;
}

function LatestBackup({ day: { day, backups } }: { day: BackupDay }) {
  const [latest] = backups;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3.5 max-wide:p-3">
      <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">{t.backups.latest}</span>
        <span className="text-sm font-semibold tabular-nums">
          {dayName(day, today(timeZone()))}, {timeIn(timeZone(), latest.taken_at)}
        </span>
        <ServerTime backup={latest} />
        <span className="text-xs text-muted-foreground">{formatBytes(latest.bytes)}</span>
      </span>
      <Button render={<a {...fileOf(latest)} aria-label={t.backups.downloadLatest} />}>
        <DownloadIcon aria-hidden />
        {t.backups.download}
      </Button>
    </div>
  );
}

/** One day: one button that downloads its backup, or asks which when it has several. */
function DayRow({ day, backups }: BackupDay) {
  const name = dayName(day, today(timeZone()));
  const [only] = backups;
  const several = backups.length > 1;
  return (
    <li className="flex items-center justify-between gap-3 border-t border-border py-2 first:border-t-0">
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">{name}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {several
            ? t.backups.count(backups.length)
            : `${timeIn(timeZone(), only.taken_at)} · ${formatBytes(only.bytes)}`}
        </span>
        {!several && <ServerTime backup={only} />}
      </span>
      {several ? (
        <Menu>
          <MenuTrigger
            render={<Button variant="outline" />}
            aria-label={t.backups.downloadFrom(name)}
          >
            <DownloadIcon aria-hidden />
            {t.backups.download}
            <ChevronDownIcon aria-hidden className="text-muted-foreground" />
          </MenuTrigger>
          <MenuContent align="end" className="w-60">
            {backups.map((backup) => {
              const link = fileOf(backup);
              return (
                <MenuItem
                  key={backup.name}
                  value={backup.name}
                  render={<a {...link} />}
                  className="justify-between whitespace-nowrap tabular-nums"
                >
                  <span className="flex flex-col">
                    {timeIn(timeZone(), backup.taken_at)}
                    <ServerTime backup={backup} />
                  </span>
                  <span className="text-xs text-muted-foreground">{formatBytes(backup.bytes)}</span>
                </MenuItem>
              );
            })}
          </MenuContent>
        </Menu>
      ) : (
        <Button
          variant="outline"
          render={
            <a
              {...fileOf(only)}
              aria-label={t.backups.downloadNamed(`${name}, ${timeIn(timeZone(), only.taken_at)}`)}
            />
          }
        >
          <DownloadIcon aria-hidden />
          {t.backups.download}
        </Button>
      )}
    </li>
  );
}

const RULE: Record<Exclude<Kept, "all">, string> = {
  daily: t.backups.onlyDaily(ALL_KEPT_DAYS),
  monthly: t.backups.onlyMonthly(DAILY_KEPT_DAYS),
};

/** The days of a page. Where fewer are kept, a line says so: a day with one could seem cut. */
function DayList({ days }: { days: readonly BackupDay[] }) {
  const kept = rulesOf(days);
  return (
    <ul aria-label={t.backups.byDay} className="flex flex-col">
      {days.map((day, i) => {
        const rule = kept[i] ?? "all";
        return (
          <Fragment key={day.day}>
            {rule !== "all" && rule !== kept[i - 1] && (
              <li className="border-t border-border py-2 text-caption text-muted-foreground first:border-t-0">
                {RULE[rule]}
              </li>
            )}
            <DayRow {...day} />
          </Fragment>
        );
      })}
    </ul>
  );
}

/**
 * The backups there are: the latest, then the days that have one in pages, and a calendar that
 * opens the page of a day.
 */
export function BackupDays({ backups }: { backups: readonly Backup[] }) {
  const [chosen, setChosen] = useState("");
  const [start, setStart] = useState(0);
  // A short list is paged from when the calendar skips a part of it.
  const [paged, setPaged] = useState(false);
  const days = byDay(backups, timeZone());
  const [latest] = days;
  if (!latest) return null;
  // The list can get shorter while it is open, as backups expire.
  const from = Math.min(start, days.length - 1);
  const page = days.slice(from, from + DAYS);
  const missing = chosen !== "" && page.every(({ day }) => day !== chosen);
  return (
    <>
      <LatestBackup day={latest} />
      <div className="flex max-w-sm flex-col gap-1.5 pt-2">
        <span aria-hidden className="text-sm font-semibold">
          {t.backups.goToDay}
        </span>
        <DateField
          label={t.backups.goToDay}
          value={chosen}
          timeZone={timeZone()}
          onValueChange={(day) => {
            setChosen(day);
            const at = startAt(days, day);
            setStart(at);
            if (at > 0) setPaged(true);
          }}
          className="w-full"
        />
      </div>
      {missing && (
        <Notice tone="warning" icon={CalendarXIcon}>
          {t.backups.noneThatDay(formatLongDate(chosen, locale))}
        </Notice>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">{t.backups.byDay}</h3>
        <DayList days={page} />
        {(paged || days.length > DAYS) && (
          <BackupPages
            days={page}
            first={from === 0}
            last={from + DAYS >= days.length}
            onTurn={(by) => {
              setChosen("");
              setStart(Math.max(0, from + by * DAYS));
            }}
          />
        )}
      </div>
    </>
  );
}
