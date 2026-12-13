import { useQueryClient } from "@tanstack/react-query";

import { deviceTimeZone } from "@/shared/properties";
import { SettingsSection } from "@/web/components/settings/settings-section";
import { ChoicePicker } from "@/web/components/shell/choice-picker";
import { useStore } from "@/web/hooks/store.hook";
import { keys } from "@/web/lib/queries";
import { chosenTimeZone } from "@/web/lib/time-zone";

const ZONES = Intl.supportedValuesOf("timeZone").map((zone) => ({ id: zone, label: zone }));

/** Which time zone this device reads "today" in. */
export function DatesSection() {
  const chosen = useStore(chosenTimeZone);
  const queryClient = useQueryClient();
  const automatic = `Automatic (${deviceTimeZone() ?? "UTC"})`;
  return (
    <SettingsSection
      id="dates"
      title="Dates"
      description="What today means in a search such as #due<today, on this device."
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-semibold">Time zone</span>
          <span className="text-caption text-muted-foreground">
            The device's own, or always the same one.
          </span>
        </div>
        <ChoicePicker
          words={{
            label: "Time zone:",
            pick: "Pick a time zone",
            find: "Find a time zone",
            list: "Time zones",
            all: automatic,
            chosenAll: automatic,
            missing: "No time zone is called",
          }}
          choices={ZONES}
          value={chosen}
          onValueChange={(zone) => {
            chosenTimeZone.set(zone);
            // What today's searches found was for the zone before.
            void queryClient.invalidateQueries({ queryKey: keys.notes });
          }}
        />
      </div>
    </SettingsSection>
  );
}
