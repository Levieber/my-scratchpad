import type { ReactNode } from "react";

import { DIALECT_VERSION } from "@/modules/blocks/domain/markdown";
import { LAYOUTS_VERSION } from "@/modules/views/domain/layouts";
import { BUILD } from "@/shared/domain/build";
import { releaseUrl } from "@/shared/domain/release";
import { VERSION } from "@/shared/domain/version";
import { SettingsSection } from "@/web/components/settings/settings-section";
import { AppVersion } from "@/web/components/shell/app-version";
import { Loading } from "@/web/components/shell/loading";
import { QuietLink } from "@/web/components/shell/quiet";
import { useImportLimits } from "@/web/hooks/transfer.hook";
import { useServerVersion } from "@/web/hooks/version.hook";
import { locale, t } from "@/web/lib/lang";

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
  // The server writes the archive, so its version is the server's: the newest it reads.
  const archive = useImportLimits()?.formats.at(-1);
  const built =
    BUILD.built_at &&
    new Date(BUILD.built_at).toLocaleString(locale, {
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
