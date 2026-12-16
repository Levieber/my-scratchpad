import { LockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { t } from "@/web/lib/lang";

/** What a component card says where its figures would be. */
export const Said = ({ children }: { children: ReactNode }) => (
  <span className="flex items-center gap-1.5 text-caption text-muted-foreground">{children}</span>
);

export const Failed = ({ children }: { children: ReactNode }) => (
  <span role="alert" className="text-caption wrap-anywhere text-destructive">
    {children}
  </span>
);

/** A shared page's history of a note that isn't shared itself. */
export const NotShared = () => (
  <Said>
    <LockIcon className="size-3.5 shrink-0" aria-hidden />
    {t.components.historyNotShared}
  </Said>
);
