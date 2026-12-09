import type { ReactNode } from "react";

import { PageSection } from "@/web/components/shell/page";

/**
 * One part of Settings: a page section, with why its controls can't be used now (offline) said
 * before them.
 */
export function SettingsSection({
  id,
  title,
  description,
  unavailable,
  children,
}: {
  id: string;
  title: string;
  description: ReactNode;
  /** Said, in the destructive color, while the section's controls can't work. */
  unavailable?: string | false;
  children: ReactNode;
}) {
  return (
    <PageSection id={id} title={title} description={description}>
      {unavailable && <output className="text-sm text-destructive">{unavailable}</output>}
      {children}
    </PageSection>
  );
}
