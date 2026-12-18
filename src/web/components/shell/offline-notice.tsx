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
 * With `stale`, also while a read has failed behind content that stays on screen: set by what is
 * the whole screen (a `Page`, a note). With `inner`, a part of a screen that has its own: a
 * failure is that one's to tell, so it is not told twice.
 */
export function UnreadScope({
  children,
  stale = false,
  inner = false,
}: {
  children: ReactNode;
  stale?: boolean;
  inner?: boolean;
}) {
  const [unread] = useState(() => new Store(0));
  const cause = useUnreadCause();
  return (
    <Unread value={unread}>
      {((useStore(unread) > 0 && !(inner && cause === "failed")) ||
        (stale && cause === "failed")) && <ReadNotice />}
      {children}
    </Unread>
  );
}
