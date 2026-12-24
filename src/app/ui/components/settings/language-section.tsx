import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { DICTIONARIES, type Lang } from "@/shared/i18n";
import { Select } from "@/shared/ui/components/controls/select";
import { chooseLanguage, chosenLang, resolveLanguage, t } from "@/shared/ui/helpers/lang";

/** Each language by its own name, to be found by someone who reads only that one. */
const NAMES: Record<Lang, string> = { en: "English", "pt-BR": "Português (Brasil)" };

/** Which language the app is written in on this device. */
export function LanguageSection() {
  const browsers = resolveLanguage("", navigator.languages).lang;
  const automatic = t.settings.automatic(NAMES[browsers]);
  return (
    <SettingsSection
      id="language"
      title={t.settings.language}
      description={t.settings.languageDescription}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-semibold">{t.settings.language}</span>
          <span className="text-caption text-muted-foreground">{t.settings.languageChoice}</span>
        </div>
        <Select
          label={t.settings.language}
          popupLabel={t.settings.pickLanguage}
          listLabel={t.settings.languages}
          allOption={{ label: automatic, triggerLabel: automatic }}
          options={(Object.keys(DICTIONARIES) as Lang[]).map((value) => ({
            value,
            label: NAMES[value],
          }))}
          value={chosenLang}
          onValueChange={(next) => chooseLanguage(next as Lang | "")}
        />
      </div>
    </SettingsSection>
  );
}
