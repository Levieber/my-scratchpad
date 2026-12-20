import { AboutSection } from "@/web/components/settings/about-section";
import { AccountSection } from "@/web/components/settings/account-section";
import { AppsSection } from "@/web/components/settings/apps-section";
import { DataSection } from "@/web/components/settings/data-section";
import { DatesSection } from "@/web/components/settings/dates-section";
import { DevicesSection } from "@/web/components/settings/devices-section";
import { LanguageSection } from "@/web/components/settings/language-section";
import { SettingsSection } from "@/web/components/settings/settings-section";
import { TokensSection } from "@/web/components/settings/tokens-section";
import { Page, PageHeader } from "@/web/components/shell/page";
import { ThemeSwitcher } from "@/web/components/shell/theme-switcher";
import { PageNav } from "@/web/components/workspace/page-nav";
import { t } from "@/web/lib/lang";

/**
 * The settings page: this device's theme and time zone, taking the notes out or in, and which version this is.
 * Shared links and Recently deleted have their own pages in the workspace rail (/shared, /trash).
 */
export function Settings() {
  return (
    <Page width="wide" header={<PageHeader title={t.settings.title} leading={<PageNav />} />}>
      <SettingsSection
        id="appearance"
        title={t.settings.appearance}
        description={t.settings.appearanceDescription}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold">{t.settings.theme}</span>
            <span className="text-caption text-muted-foreground">
              {t.settings.themeDescription}
            </span>
          </div>
          <ThemeSwitcher />
        </div>
      </SettingsSection>

      <DatesSection />

      <LanguageSection />

      <DevicesSection />

      <AppsSection />

      <TokensSection />

      <DataSection />

      <AccountSection />

      <AboutSection />
    </Page>
  );
}
