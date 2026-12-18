import { WifiOffIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { FailedNotice } from "@/web/components/shell/failed-notice";
import { WarningCard } from "@/web/components/shell/warning-card";
import { useStore } from "@/web/hooks/store.hook";
import { useUnreadCause } from "@/web/hooks/unread-cause.hook";
import { Unread } from "@/web/hooks/unread.hook";
import { t } from "@/web/lib/lang";
import { Store } from "@/web/lib/store";

/** A warning that part of what should be here can't be read while offline. */
export const OfflineNotice = () => (
  <WarningCard
    slot="pad-offline-notice"
    icon={WifiOffIcon}
    title={t.shell.offlineTitle}
    body={t.shell.offlineBody}
  />
);

/** What stands in for reads that can't be had: the connection, else the server, is the cause. */
export const ReadNotice = () =>
  useUnreadCause() === "failed" ? <FailedNotice /> : <OfflineNotice />;

/**
 * A screen, or a note's text, that warns once, at its top, however many of its parts are unread.
 * With `stale`, also while a read has failed behind content that stays on screen (a `Page`, not a
 * note beside it: one notice for the screen).
 */
export function UnreadScope({ children, stale = false }: { children: ReactNode; stale?: boolean }) {
  const [unread] = useState(() => new Store(0));
  const cause = useUnreadCause();
  return (
    <Unread value={unread}>
      {(useStore(unread) > 0 || (stale && cause === "failed")) && <ReadNotice />}
      {children}
    </Unread>
  );
}
