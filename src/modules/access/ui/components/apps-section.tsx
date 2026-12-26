import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import type { ConnectedApp } from "@/modules/access/domain/oauth";
import { PermissionsButton } from "@/modules/access/ui/components/permissions";
import { useGrants } from "@/modules/access/ui/hooks/grants.hook";
import { appOrigin } from "@/modules/activity/ui/helpers/app-origin";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

/** Where its changes say they come from: ` via mcp or pad · claude-code`. */
const from = (app: ConnectedApp) => {
  const origin = appOrigin(app);
  return origin && ` ${t.query.via(origin)}`;
};

/** The apps signed in with OAuth, each with its permissions, its last use and a way to end it. */
export function AppsSection() {
  const { apps, loading, open, disconnect, busy, disconnecting } = useGrants();
  const online = useOnline();
  // A server with no token has no sign-in, so no apps to show.
  if (open) return null;
  return (
    <SettingsSection
      id="apps"
      title={t.settings.apps}
      description={t.settings.appsDescription}
      unavailable={!online && !loading && t.settings.appsOffline}
    >
      {loading && <Loading shape="rows" />}
      {disconnecting && (
        <Notice tone="working">{t.settings.disconnecting(disconnecting.name)}</Notice>
      )}
      {!loading && apps.length === 0 && (
        <p className="text-sm text-muted-foreground">{t.settings.appsNone}</p>
      )}
      <ul className="flex flex-col gap-2">
        {apps.map((app) => (
          <li
            key={app.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
          >
            <span className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                <span className="min-w-0 wrap-break-word">{app.name}</span>
                <PermissionsButton
                  name={app.name}
                  scopes={app.scopes}
                  label={t.settings.appScopes(app.scopes.length)}
                />
              </span>
              <span className="text-xs text-muted-foreground wrap-break-word">
                {app.limit && `${t.limit.only(app.limit.tag)} · `}
                {app.as_human ? t.settings.appWritesAsYou : t.settings.appWritesAsApp(app.author)}
                {from(app)}
                {" · "}
                {t.settings.lastUsed(ago(app.last_used_at))}
              </span>
            </span>
            <Button
              variant="outline"
              disabled={!online || (busy && disconnecting?.id !== app.id)}
              pending={disconnecting?.id === app.id}
              aria-label={t.settings.disconnectNamed(app.name)}
              onClick={() => disconnect(app)}
            >
              {t.settings.disconnect}
            </Button>
          </li>
        ))}
      </ul>
    </SettingsSection>
  );
}
