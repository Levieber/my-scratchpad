import { ArrowRightIcon } from "lucide-react";

import { Button } from "@/shared/ui/components/controls/button";
import { STATUS_BUTTON, StatusScreen } from "@/shared/ui/components/messages/status-screen";
import { t } from "@/shared/ui/helpers/lang";

/**
 * The whole screen when the app broke while drawing itself: what happened, and Reload, which also
 * brings back a script that didn't download. It needs nothing from the server or the app's state.
 */
export function CrashScreen({ onReload }: { onReload: () => void }) {
  return (
    <StatusScreen
      slot="pad-crash"
      title={t.shell.crashTitle}
      body={t.shell.crashBody}
      glyph={t.shell.crashGlyph}
      actions={
        <>
          <Button className={STATUS_BUTTON} onClick={onReload}>
            {t.shell.reload}
          </Button>
          {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- Button's children are the link's text */}
          <Button variant="ghost" className={STATUS_BUTTON} render={<a href="/" />}>
            {t.shell.goHome}
            <ArrowRightIcon aria-hidden />
          </Button>
        </>
      }
    />
  );
}
