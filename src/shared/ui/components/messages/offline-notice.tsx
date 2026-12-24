import { WifiOffIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { useUnreadCause } from "@/modules/offline/ui/hooks/unread-cause.hook";
import { FailedNotice } from "@/shared/ui/components/messages/failed-notice";
import { WarningCard } from "@/shared/ui/components/messages/warning-card";
import { t } from "@/shared/ui/helpers/lang";
import { Store } from "@/shared/ui/helpers/store";
import { useStore } from "@/shared/ui/hooks/store.hook";
import { Unread } from "@/shared/ui/hooks/unread.hook";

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
