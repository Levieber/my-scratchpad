import { PageNav } from "@/app/ui/components/rail/page-nav";
import { AboutSection } from "@/app/ui/components/settings/about-section";
import { DatesSection } from "@/app/ui/components/settings/dates-section";
import { LanguageSection } from "@/app/ui/components/settings/language-section";
import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { StartSection } from "@/modules/docs/ui/components/start-section";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import { ThemeSwitcher } from "@/shared/ui/components/frame/theme-switcher";
import { t } from "@/shared/ui/helpers/lang";

/**
 * The settings page: this device's theme, dates, and language, the first steps again, and
 * which version this is. Auth, devices, apps, tokens, and user management live in Account & access
 * (`/account`); Shared links and the trash have their own pages (`/shared`, `/trash`).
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

      <StartSection />

      <AboutSection />
    </Page>
  );
}
