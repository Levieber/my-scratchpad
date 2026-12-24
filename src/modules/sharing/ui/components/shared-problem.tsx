import {
  CircleAlertIcon,
  type LucideIcon,
  RefreshCwIcon,
  UnlinkIcon,
  WifiOffIcon,
} from "lucide-react";

import type { SharedProblem as Problem } from "@/modules/sharing/ui/hooks/shares.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { t } from "@/shared/ui/helpers/lang";

const SAID: Record<Problem, { Icon: LucideIcon; title: string; body: string }> = {
  gone: { Icon: UnlinkIcon, title: t.visitor.goneTitle, body: t.visitor.gone },
  offline: { Icon: WifiOffIcon, title: t.visitor.offlineTitle, body: t.visitor.offline },
  failed: { Icon: CircleAlertIcon, title: t.visitor.failedTitle, body: t.visitor.failed },
};

/** Why a shared note isn't here, and a way to ask again, unless its link is gone for good. */
export function SharedProblem({
  problem,
  retry,
  retrying,
}: {
  problem: Problem;
  retry: () => void;
  retrying: boolean;
}) {
  const { Icon, title, body } = SAID[problem];
  return (
    <section
      data-slot="pad-shared-sheet"
      className="mx-auto mt-[8dvh] flex w-full max-w-120 flex-col items-center gap-3 rounded-lg border border-border bg-card p-8 text-center max-wide:p-6"
    >
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <h1 className="text-title font-bold">{title}</h1>
      <p className="max-w-80 text-sm text-pretty text-muted-foreground">{body}</p>
      {problem !== "gone" && (
        <Button className="mt-1" pending={retrying} onClick={retry}>
          <RefreshCwIcon />
          {t.visitor.tryAgain}
        </Button>
      )}
    </section>
  );
}
