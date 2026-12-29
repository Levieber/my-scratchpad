import { TriangleAlertIcon } from "lucide-react";

import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { useSessions } from "@/modules/access/ui/hooks/sessions.hook";
import { ago, dateTime } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Badge } from "@/shared/ui/components/content/badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { WarningCard } from "@/shared/ui/components/messages/warning-card";
import { nameOf } from "@/shared/ui/helpers/device";
import { t } from "@/shared/ui/helpers/lang";

/**
 * The browsers signed in, each with a way to sign it out. On a server that asks for no token,
 * which has none, a warning that anyone may read and change the notes.
 */
export function DevicesSection() {
  const { sessions, loading, open, signOut, busy, signingOut } = useSessions();
  const online = useOnline();
  return (
    <SettingsSection
      id="devices"
      title={t.settings.devices}
      description={t.settings.devicesDescription}
      unavailable={!open && !online && !loading && t.settings.devicesOffline}
    >
      {open && (
        <WarningCard
          slot="pad-no-token-notice"
          icon={TriangleAlertIcon}
          title={t.settings.noTokenTitle}
          body={t.settings.noTokenBody}
        />
      )}
      {loading && <Loading shape="rows" />}
      {signingOut && (
        <Notice tone="working">{t.settings.signingOut(nameOf(signingOut.user_agent))}</Notice>
      )}
      <ul className="flex flex-col gap-2">
        {sessions.map((s) => {
          const name = nameOf(s.user_agent);
          const since = dateTime(s.created_at);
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
                  {t.settings.signedIn(since)} ·{" "}
                  <span className="whitespace-nowrap">
                    {t.settings.lastUsed(ago(s.last_used_at))}
                  </span>
                </span>
              </span>
              <Button
                variant="outline"
                disabled={!online || (busy && signingOut?.id !== s.id)}
                pending={signingOut?.id === s.id}
                aria-label={
                  s.current ? t.settings.signOutThis : t.settings.signOutNamed(name, since)
                }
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
