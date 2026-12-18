import { TriangleAlertIcon } from "lucide-react";

import { Button } from "@/web/components/shell/button";
import { WarningCard } from "@/web/components/shell/warning-card";
import { useStore } from "@/web/hooks/store.hook";
import { t } from "@/web/lib/lang";
import { uncaught } from "@/web/lib/uncaught";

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
