import type { ReactNode } from "react";

import { BUILD } from "@/shared/build";
import { LAYOUTS_VERSION } from "@/shared/layouts";
import { DIALECT_VERSION } from "@/shared/markdown";
import { releaseUrl } from "@/shared/release";
import { VERSION } from "@/shared/version";
import { SettingsSection } from "@/web/components/settings/settings-section";
import { AppVersion } from "@/web/components/shell/app-version";
import { QuietLink } from "@/web/components/shell/quiet";
import { useImportLimits } from "@/web/hooks/transfer.hook";
import { useServerVersion } from "@/web/hooks/version.hook";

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
    new Date(BUILD.built_at).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  return (
    <SettingsSection
      id="about"
      title="About"
      description="Which version this is: the app on this device, the server it talks to, and the formats they read and write."
    >
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3">
        <table className="self-start text-sm">
          <tbody>
            <Line label="App">
              <QuietLink
                href={releaseUrl(`v${VERSION}`)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Release v${VERSION}`}
              >
                v{VERSION}
              </QuietLink>
              {" · "}
              <AppVersion />
              {built && ` · built ${built}`}
            </Line>
            <Line label="Server">{server === undefined ? "…" : (server ?? "unknown")}</Line>
            <Line label="Bun">{BUILD.bun ?? "unknown"}</Line>
            <Line label="Note format">v{DIALECT_VERSION}</Line>
            <Line label="Layout options">v{LAYOUTS_VERSION}</Line>
            <Line label="Export archive">{archive ? `v${archive}` : "unknown"}</Line>
          </tbody>
        </table>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2.5 text-caption">
          <QuietLink href="/openapi.json" target="_blank" rel="noopener noreferrer">
            OpenAPI docs
          </QuietLink>
          <QuietLink href="/llms.txt" target="_blank" rel="noopener noreferrer">
            llms.txt
          </QuietLink>
        </div>
      </div>
    </SettingsSection>
  );
}
