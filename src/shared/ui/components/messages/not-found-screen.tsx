import { ArrowLeftIcon } from "lucide-react";

import { isAppAddress } from "@/shared/domain/pages";
import { Button } from "@/shared/ui/components/controls/button";
import { STATUS_BUTTON, StatusScreen } from "@/shared/ui/components/messages/status-screen";
import { t } from "@/shared/ui/helpers/lang";

/** Whether the page before this one is a page of the app, so Back leads somewhere in it. */
export function cameFromApp() {
  if (document.referrer) {
    try {
      const from = new URL(document.referrer);
      if (from.origin === location.origin && isAppAddress(from.pathname)) return true;
    } catch {}
  }
  // Referrer-Policy: no-referrer withholds `document.referrer` on same-origin navigations too;
  // main.tsx marks this tab when it loads an app page so Back works without sending referrers.
  try {
    return sessionStorage.getItem("pad-in-app") === "1" && history.length > 1;
  } catch {
    return false;
  }
}

/**
 * An address that is no page of the app, standing on its own: it asks the server nothing, so it
 * shows signed out and offline alike. Home leads to the sign-in screen when there is no session.
 */
export function NotFoundScreen() {
  return (
    <StatusScreen
      slot="pad-not-found"
      title={t.shell.notFoundTitle}
      body={t.shell.notFoundBody}
      glyph="404"
      actions={
        <>
          {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- Button's children are the link's text */}
          <Button className={STATUS_BUTTON} render={<a href="/" />}>
            {t.shell.goHome}
          </Button>
          {cameFromApp() && (
            <Button variant="ghost" className={STATUS_BUTTON} onClick={() => history.back()}>
              <ArrowLeftIcon aria-hidden />
              {t.shell.goBack}
            </Button>
          )}
        </>
      }
    />
  );
}
