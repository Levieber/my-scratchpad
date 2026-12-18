import { SearchXIcon } from "lucide-react";
import { useEffect } from "react";

import { isAppAddress } from "@/shared/pages";
import { Button } from "@/web/components/shell/button";
import { APP } from "@/web/components/shell/page";
import { t } from "@/web/lib/lang";

/** Whether the page before this one is a page of the app, so Back leads somewhere in it. */
export function cameFromApp() {
  if (!document.referrer) return false;
  const from = new URL(document.referrer);
  return from.origin === location.origin && isAppAddress(from.pathname);
}

/**
 * An address that is no page of the app, standing on its own: it asks the server nothing, so it
 * shows signed out and offline alike. Home leads to the sign-in screen when there is no session.
 */
export function NotFoundScreen() {
  useEffect(() => {
    document.title = `${t.shell.notFoundTitle} · ${APP}`;
  }, []);
  return (
    <div
      data-slot="pad-not-found"
      className="flex h-dvh items-center justify-center overflow-y-auto p-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <main className="flex w-full max-w-sm flex-col items-center gap-4 text-center">
        <SearchXIcon aria-hidden className="size-6 text-muted-foreground" />
        <div className="flex flex-col gap-1.5">
          <h1 className="text-title font-bold text-balance">{t.shell.notFoundTitle}</h1>
          <p className="text-sm text-pretty text-muted-foreground">{t.shell.notFoundBody}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- Button's children are the link's text */}
          <Button render={<a href="/" />}>{t.shell.goHome}</Button>
          {cameFromApp() && (
            <Button variant="outline" onClick={() => history.back()}>
              {t.shell.goBack}
            </Button>
          )}
        </div>
      </main>
    </div>
  );
}
