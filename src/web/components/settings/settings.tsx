import { ArrowLeftIcon } from "lucide-react";

import { AboutSection } from "@/web/components/settings/about-section";
import { DataSection } from "@/web/components/settings/data-section";
import { SettingsSection } from "@/web/components/settings/settings-section";
import { SharesSection } from "@/web/components/settings/shares-section";
import { TrashSection } from "@/web/components/settings/trash-section";
import { IconButton } from "@/web/components/shell/icon-button";
import { Page, PageHeader } from "@/web/components/shell/page";
import { ThemeSwitcher } from "@/web/components/shell/theme-switcher";
import { go } from "@/web/hooks/route.hook";

/**
 * The settings page: this device's theme, the notes shared by link, what was deleted lately,
 * taking the notes out or in, and which version this is.
 */
export function Settings() {
  return (
    <Page
      width="reading"
      header={
        <PageHeader
          title="Settings"
          leading={
            <IconButton label="Back to notes" onClick={() => go("notes")}>
              <ArrowLeftIcon />
            </IconButton>
          }
        />
      }
    >
      <SettingsSection
        id="appearance"
        title="Appearance"
        description="Theme on this device: its own setting, or always light or dark."
      >
        <ThemeSwitcher className="self-start" />
      </SettingsSection>

      <SharesSection />

      <TrashSection />

      <DataSection />

      <AboutSection />
    </Page>
  );
}
