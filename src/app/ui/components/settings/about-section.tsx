import type { ReactNode } from "react";

import { SettingsSection } from "@/app/ui/components/settings/settings-section";
import { useTimeZone } from "@/app/ui/hooks/time-zone.hook";
import { useServerVersion } from "@/app/ui/hooks/version.hook";
import { DIALECT_VERSION } from "@/modules/blocks/domain/markdown";
import { useImportLimits } from "@/modules/data/ui/hooks/transfer.hook";
import { LAYOUTS_VERSION } from "@/modules/views/domain/layouts";
import { BUILD } from "@/shared/domain/build";
import { releaseUrl } from "@/shared/domain/release";
import { VERSION } from "@/shared/domain/version";
import { QuietLink } from "@/shared/ui/components/content/quiet";
import { AppVersion } from "@/shared/ui/components/frame/app-version";
import { Loading } from "@/shared/ui/components/messages/loading";
import { locale, t } from "@/shared/ui/helpers/lang";

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <tr>
    <th
      scope="row"
      className="py-0.5 pr-4 text-left align-baseline font-normal whitespace-nowrap text-muted-foreground"
    >
      {label}
    </th>
    <td className="py-0.5 align-baseline">{children}</td>
  </tr>
);

/**
 * Which version this is: the app on this device, the server it talks to, the Bun it was built
 * with, and the formats they read and write. When the server runs another build, a toast says so
 * on every page (VersionNotice).
 */
export function AboutSection() {
  const server = useServerVersion();
  const timeZone = useTimeZone();
  // The server writes the archive, so its version is the server's: the newest it reads.
  const archive = useImportLimits()?.formats.at(-1);
  const built =
    BUILD.built_at &&
    new Date(BUILD.built_at).toLocaleString(locale, {
      timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    });
  return (
    <SettingsSection id="about" title={t.settings.about} description={t.settings.aboutDescription}>
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
        <table className="self-start text-sm">
          <tbody>
            <Line label={t.settings.app}>
              <QuietLink
                href={releaseUrl(`v${VERSION}`)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t.settings.release(VERSION)}
              >
                v{VERSION}
              </QuietLink>
              {" · "}
              <AppVersion />
              {built && ` · ${t.settings.built(built)}`}
            </Line>
            <Line label={t.settings.server}>
              {server === undefined ? <Loading shape="figure" /> : (server ?? t.settings.unknown)}
            </Line>
            <Line label="Bun">{BUILD.bun ?? t.settings.unknown}</Line>
            <Line label={t.settings.noteFormat}>v{DIALECT_VERSION}</Line>
            <Line label={t.settings.layoutOptions}>v{LAYOUTS_VERSION}</Line>
            <Line label={t.settings.exportArchive}>
              {archive ? `v${archive}` : t.settings.unknown}
            </Line>
          </tbody>
        </table>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2.5 text-caption">
          <QuietLink href="/openapi.json" target="_blank" rel="noopener noreferrer">
            {t.settings.openApiDocs}
          </QuietLink>
          <QuietLink href="/llms.txt" target="_blank" rel="noopener noreferrer">
            llms.txt
          </QuietLink>
        </div>
      </div>
    </SettingsSection>
  );
}
