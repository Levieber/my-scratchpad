import { DownloadIcon } from "lucide-react";

import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { useSessionUser } from "@/modules/access/ui/hooks/session-user.hook";
import { useBackups } from "@/modules/data/ui/hooks/backups.hook";
import { dateTime } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Lists and downloads only the signed-in user's own scheduled backups (`backups:read:self`).
 * Admins with `backups:write:all` can also trigger a full snapshot and see aggregate stats only.
 */
export function BackupsSection() {
  const { canReadBackups, canWriteBackups } = useSessionUser();
  const online = useOnline();
  const { data, loading, error, triggering, lastRun, runError, runBackup } = useBackups(
    canReadBackups && online,
  );

  if (!canReadBackups && !canWriteBackups) return null;

  return (
    <SettingsSection
      id="backups"
      title={t.backups.title}
      description={
        data?.enabled ? t.backups.descriptionEnabled(data.every_hours) : t.backups.description
      }
      unavailable={!online && t.backups.offline}
    >
      {canWriteBackups && (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
              <span className="text-sm font-semibold">{t.backups.triggerTitle}</span>
              <span className="text-caption text-muted-foreground">
                {t.backups.triggerDescription}
              </span>
            </div>
            <Button
              variant="outline"
              pending={triggering}
              disabled={!online || data?.enabled === false}
              onClick={runBackup}
            >
              {t.backups.triggerButton}
            </Button>
          </div>
          {runError && <Notice tone="error">{runError}</Notice>}
          {lastRun && (
            <Notice tone="success">
              {t.backups.triggerDone(lastRun.count, formatBytes(lastRun.bytes), lastRun.pruned)}
            </Notice>
          )}
        </div>
      )}

      {canReadBackups && (
        <div className="flex flex-col gap-2">
          {loading && <Loading shape="rows" />}
          {error && <Notice tone="error">{error}</Notice>}
          {!loading && !error && data && !data.enabled && (
            <AlertCard slot="pad-backups-off" tone="warning">
              {t.backups.disabled}
            </AlertCard>
          )}
          {!loading && !error && data?.enabled && data.backups.length === 0 && (
            <p className="text-sm text-muted-foreground">{t.backups.empty}</p>
          )}
          {!loading && !error && data?.enabled && data.backups.length > 0 && (
            <ul className="flex flex-col gap-2">
              {data.backups.map((b) => (
                <li
                  key={b.name}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
                >
                  <span className="flex min-w-0 flex-1 basis-52 flex-col gap-0.5">
                    <span className="truncate font-mono text-sm font-medium">{b.name}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {dateTime(b.taken_at)} · {formatBytes(b.bytes)}
                    </span>
                  </span>
                  <Button
                    variant="outline"
                    render={
                      <a
                        href={`/api/backups/${encodeURIComponent(b.name)}`}
                        download={b.name}
                        aria-label={t.backups.downloadNamed(b.name)}
                      />
                    }
                  >
                    <DownloadIcon aria-hidden />
                    {t.backups.download}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </SettingsSection>
  );
}
