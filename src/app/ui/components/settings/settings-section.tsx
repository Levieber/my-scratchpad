import { WifiOffIcon } from "lucide-react";
import type { ReactNode } from "react";

import { PageSection } from "@/shared/ui/components/frame/page";
import { Notice } from "@/shared/ui/components/messages/notice";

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
  /** Said, as a warning, while the section's controls can't work. */
  unavailable?: string | false;
  children: ReactNode;
}) {
  return (
    <PageSection id={id} title={title} description={description}>
      {unavailable && (
        <Notice tone="warning" icon={WifiOffIcon}>
          {unavailable}
        </Notice>
      )}
      {children}
    </PageSection>
  );
}
