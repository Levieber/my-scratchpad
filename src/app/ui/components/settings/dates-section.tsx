import { useQueryClient } from "@tanstack/react-query";

import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { keys } from "@/app/ui/helpers/queries";
import { chosenTimeZone, zoneChoices } from "@/app/ui/helpers/time-zone";
import { deviceTimeZone } from "@/modules/properties/domain/properties";
import { Select } from "@/shared/ui/components/controls/select";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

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
