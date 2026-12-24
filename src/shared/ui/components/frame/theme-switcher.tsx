import { type LucideIcon, MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

import { SingleChoice, SingleChoiceItem } from "@/shared/ui/components/controls/choice";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { t } from "@/shared/ui/helpers/lang";
import { type Theme, theme, THEMES } from "@/shared/ui/helpers/theme";
import { cn } from "@/shared/ui/helpers/utils";
import { useStore } from "@/shared/ui/hooks/store.hook";

const OPTIONS: Record<Theme, { label: string; hint: string; Icon: LucideIcon }> = {
  system: { label: t.theme.system, hint: t.theme.systemHint, Icon: MonitorIcon },
  light: { label: t.theme.light, hint: t.theme.light, Icon: SunIcon },
  dark: { label: t.theme.dark, hint: t.theme.dark, Icon: MoonIcon },
};

/**
 * System, Light or Dark, for this device: a radio group of icons (one tab stop, arrow keys
 * inside), each named for screen readers and explained on hover and focus.
 */
export function ThemeSwitcher({ className }: { className?: string }) {
  const chosen = useStore(theme);
  return (
    <SingleChoice<Theme>
      data-slot="pad-theme-switcher"
      aria-label={t.settings.theme}
      spacing={0}
      className={cn("flex-none", className)}
      value={chosen}
      onValueChange={(next) => theme.set(next)}
    >
      {THEMES.map((name) => {
        const { label, hint, Icon } = OPTIONS[name];
        return (
          <Hint key={name} label={hint}>
            <SingleChoiceItem value={name} aria-label={label} className="h-6 min-w-6 px-1">
              <Icon className="size-3.5" />
            </SingleChoiceItem>
          </Hint>
        );
      })}
    </SingleChoice>
  );
}
