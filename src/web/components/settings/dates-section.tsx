import { useQueryClient } from "@tanstack/react-query";

import { deviceTimeZone } from "@/modules/properties/domain/properties";
import { SettingsSection } from "@/web/components/settings/settings-section";
import { Select } from "@/web/components/shell/select";
import { useStore } from "@/web/hooks/store.hook";
import { t } from "@/web/lib/lang";
import { keys } from "@/web/lib/queries";
import { chosenTimeZone, zoneChoices } from "@/web/lib/time-zone";

/** Which time zone this device reads "today" in. */
export function DatesSection() {
  const chosen = useStore(chosenTimeZone);
  const queryClient = useQueryClient();
  const automatic = t.settings.automatic(deviceTimeZone() ?? "UTC");
  return (
    <SettingsSection id="dates" title={t.settings.dates} description={t.settings.datesDescription}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-semibold">{t.settings.timeZone}</span>
          <span className="text-caption text-muted-foreground">
            {t.settings.timeZoneDescription}
          </span>
        </div>
        <Select
          label={t.settings.timeZone}
          popupLabel={t.settings.pickTimeZone}
          listLabel={t.settings.timeZones}
          allOption={{ label: automatic, triggerLabel: automatic }}
          options={zoneChoices(chosen).map((z) => ({ value: z.id, label: z.label }))}
          value={chosen}
          onValueChange={(zone) => {
            chosenTimeZone.set(zone);
            // What today's searches found was for the zone before.
            void queryClient.invalidateQueries({ queryKey: keys.notes });
          }}
          search={{ label: t.settings.findTimeZone, empty: t.settings.noTimeZone }}
        />
      </div>
    </SettingsSection>
  );
}
