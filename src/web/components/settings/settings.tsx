import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { AboutSection } from "@/web/components/settings/about-section";
import { DataSection } from "@/web/components/settings/data-section";
import { SettingsSection } from "@/web/components/settings/settings-section";
import { SharesSection } from "@/web/components/settings/shares-section";
import { TrashSection } from "@/web/components/settings/trash-section";
import { Hint } from "@/web/components/shell/hint";
import { ThemeSwitcher } from "@/web/components/shell/theme-switcher";
import { Button } from "@/web/components/ui/button";
import { go } from "@/web/hooks/route.hook";

/**
 * The settings page: this device's theme, the notes shared by link, what was deleted lately,
 * taking the notes out or in, and which version this is.
 */
export function Settings() {
  // A page of its own: its title names it, and focus lands on its heading, so a screen reader
  // announces where the person arrived.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const before = document.title;
    document.title = `Settings · ${before}`;
    headingRef.current?.focus();
    return () => {
      document.title = before;
    };
  }, []);

  return (
    // One scroll area, the page's column, its scrollbar at the column's edge as the list's is.
    <main className="flex scroll-column flex-col gap-4 py-3.5 [--column:820px] [--gutter:1.25rem] max-wide:py-3 max-wide:[--gutter:1rem]">
      <header className="flex items-center gap-2">
        <Hint label="Back to notes">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Back to notes"
            onClick={() => go("notes")}
          >
            <ArrowLeftIcon />
          </Button>
        </Hint>
        <h1 ref={headingRef} tabIndex={-1} className="flex-1 text-title font-bold outline-none">
          Settings
        </h1>
      </header>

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
    </main>
  );
}
