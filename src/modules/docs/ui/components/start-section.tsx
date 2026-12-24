import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import {
  useDismissOnboarding,
  useOnboarding,
  useStarterNotes,
} from "@/modules/docs/ui/hooks/onboarding.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { t } from "@/shared/ui/helpers/lang";

const ROW =
  "flex flex-wrap items-center justify-between gap-3 not-first:border-t not-first:border-border not-first:pt-3";

/** The first steps again, at any time: the starter notes, and the checklist on Home. */
export function StartSection() {
  const online = useOnline();
  const checklist = useOnboarding();
  const { dismiss, pending } = useDismissOnboarding();
  const starter = useStarterNotes();
  const open = checklist?.dismissed === false;
  return (
    <SettingsSection
      id="getting-started"
      title={t.start.settings}
      description={t.start.settingsDescription}
      unavailable={!online && t.start.offline}
    >
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
        <div className={ROW}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold">{t.start.notes}</span>
            <span className="text-caption text-muted-foreground">{t.start.notesDescription}</span>
          </div>
          <Button
            variant="outline"
            disabled={!online}
            pending={starter.pending}
            onClick={starter.add}
          >
            {t.start.addNotes}
          </Button>
        </div>
        <div className={ROW}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold">{t.start.checklist}</span>
            <span className="text-caption text-muted-foreground">
              {open ? t.start.checklistOpen : t.start.checklistClosed}
            </span>
          </div>
          <Button
            variant="outline"
            disabled={!online || !checklist}
            pending={pending}
            onClick={() => dismiss(open)}
          >
            {open ? t.start.hide : t.start.show}
          </Button>
        </div>
      </div>
    </SettingsSection>
  );
}
