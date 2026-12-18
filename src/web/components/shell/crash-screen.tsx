import { TriangleAlertIcon } from "lucide-react";
import { useEffect } from "react";

import { Button } from "@/web/components/shell/button";
import { APP } from "@/web/components/shell/page";
import { t } from "@/web/lib/lang";

/**
 * The whole screen when the app broke while drawing itself: what happened, and Reload, which also
 * brings back a script that didn't download. It needs nothing from the server or the app's state.
 */
export function CrashScreen({ onReload }: { onReload: () => void }) {
  useEffect(() => {
    document.title = `${t.shell.crashTitle} · ${APP}`;
  }, []);
  return (
    <div
      data-slot="pad-crash"
      className="flex h-dvh items-center justify-center overflow-y-auto p-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <main className="flex w-full max-w-sm flex-col items-center gap-4 text-center">
        <TriangleAlertIcon aria-hidden className="size-6 text-warning" />
        <div className="flex flex-col gap-1.5">
          <h1 className="text-title font-bold text-balance">{t.shell.crashTitle}</h1>
          <p role="alert" className="text-sm text-pretty text-muted-foreground">
            {t.shell.crashBody}
          </p>
        </div>
        <Button onClick={onReload}>{t.shell.reload}</Button>
      </main>
    </div>
  );
}
