import { SettingsSection } from "@/web/components/settings/settings-section";
import { Badge } from "@/web/components/shell/badge";
import { Button } from "@/web/components/shell/button";
import { Loading } from "@/web/components/shell/loading";
import { useOnline } from "@/web/hooks/online.hook";
import { useSessions } from "@/web/hooks/sessions.hook";
import { deviceOf } from "@/web/lib/device";
import { t } from "@/web/lib/lang";
import { ago } from "@/web/lib/listing";

const nameOf = (userAgent: string) => {
  const { browser, system } = deviceOf(userAgent);
  if (browser && system) return t.settings.deviceOn(browser, system);
  return browser ?? system ?? t.settings.unknownDevice;
};

/**
 * The browsers signed in, each with a way to sign it out. On a server that asks for no token,
 * which has none, a warning that anyone may read and change the notes.
 */
export function DevicesSection() {
  const { sessions, loading, open, signOut, busy } = useSessions();
  const online = useOnline();
  if (open)
    return (
      <SettingsSection
        id="devices"
        title={t.settings.devices}
        description={t.settings.devicesDescription}
      >
        <output className="flex flex-col gap-0.5 rounded-lg border border-warning/50 bg-warning/10 p-3.5">
          <span className="text-sm font-semibold">{t.settings.noTokenTitle}</span>
          <span className="text-caption text-pretty text-muted-foreground">
            {t.settings.noTokenBody}
          </span>
        </output>
      </SettingsSection>
    );
  return (
    <SettingsSection
      id="devices"
      title={t.settings.devices}
      description={t.settings.devicesDescription}
      unavailable={!online && !loading && t.settings.devicesOffline}
    >
      {loading && <Loading shape="rows" />}
      <ul className="flex flex-col gap-2">
        {sessions.map((s) => {
          const name = nameOf(s.user_agent);
          return (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
            >
              <span className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {name}
                  {s.current && <Badge variant="secondary">{t.settings.thisDevice}</Badge>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t.settings.lastUsed(ago(s.last_used_at))}
                </span>
              </span>
              <Button
                variant="outline"
                disabled={!online || busy}
                aria-label={s.current ? t.settings.signOutThis : t.settings.signOutNamed(name)}
                onClick={() => signOut(s)}
              >
                {t.settings.signOut}
              </Button>
            </li>
          );
        })}
      </ul>
    </SettingsSection>
  );
}
