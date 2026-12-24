import { TriangleAlertIcon } from "lucide-react";

import { Button } from "@/shared/ui/components/controls/button";
import { WarningCard } from "@/shared/ui/components/messages/warning-card";
import { t } from "@/shared/ui/helpers/lang";
import { uncaught } from "@/shared/ui/helpers/uncaught";
import { useStore } from "@/shared/ui/hooks/store.hook";

/**
 * Says an error nothing caught happened, once, above whatever is on screen. The app carries on,
 * so it can be left alone or reloaded.
 */
export function UncaughtNotice() {
  const shown = useStore(uncaught);
  if (!shown) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="bg-background">
        <WarningCard
          slot="pad-uncaught-notice"
          icon={TriangleAlertIcon}
          title={t.shell.uncaughtTitle}
          body={t.shell.uncaughtBody}
          action={
            <Button variant="outline" onClick={() => location.reload()}>
              {t.shell.reload}
            </Button>
          }
        />
      </div>
    </div>
  );
}
