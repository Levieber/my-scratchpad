import { LockIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Worded } from "@/shared/i18n";
import { ToneIcon } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";
import { wholeId } from "@/shared/ui/helpers/whole-id";

/** What a component card says where its figures would be. */
export const Said = ({ children }: { children: ReactNode }) => (
  <span className="flex items-center gap-1.5 text-caption text-muted-foreground">{children}</span>
);

/** Why there are no figures: a notice as small as the card's own words, which it sits among. */
export const Failed = ({ children }: { children: ReactNode }) => (
  <span role="alert" className="flex items-start gap-1.5 text-caption text-foreground">
    <span className="mt-0.5 flex">
      <ToneIcon tone="error" compact />
    </span>
    <span className="min-w-0 wrap-anywhere">{children}</span>
  </span>
);

/** The same, for a formula or a search the server refused. */
export const Refused = ({ failed }: { failed: Worded }) => (
  <Failed>
    <span lang={failed.lang}>{wholeId(failed.text)}</span>
  </Failed>
);

/** A shared page's history of a note that isn't shared itself. */
export const NotShared = () => (
  <Said>
    <LockIcon className="size-3.5 shrink-0" aria-hidden />
    {t.components.historyNotShared}
  </Said>
);
