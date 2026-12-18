import { WifiOffIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { FailedNotice } from "@/web/components/shell/failed-notice";
import { useFailed } from "@/web/hooks/failed.hook";
import { useSaid } from "@/web/hooks/said.hook";
import { useStore } from "@/web/hooks/store.hook";
import { Unread } from "@/web/hooks/unread.hook";
import { t } from "@/web/lib/lang";
import { Store } from "@/web/lib/store";

/** A warning that part of what should be here can't be read while offline. */
export function OfflineNotice() {
  const title = useSaid(t.shell.offlineTitle);
  const body = useSaid(t.shell.offlineBody);
  return (
    <output
      data-slot="pad-offline-notice"
      className="flex flex-none gap-3 rounded-lg border border-warning/50 bg-warning/10 p-3.5"
    >
      <WifiOffIcon aria-hidden className="mt-0.5 size-4 flex-none text-warning" />
      {/* Its room is kept from the start: the words arrive a frame later, to be read out. */}
      <span className="flex min-h-10 min-w-0 flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-caption text-pretty text-muted-foreground">{body}</span>
      </span>
    </output>
  );
}

/** What stands in for reads that can't be had: the connection, else the server, is the cause. */
export const ReadNotice = () => (useFailed() ? <FailedNotice /> : <OfflineNotice />);

/** A screen, or a note's text, that warns once, at its top, however many of its parts are unread. */
export function UnreadScope({ children }: { children: ReactNode }) {
  const [unread] = useState(() => new Store(0));
  return (
    <Unread value={unread}>
      {useStore(unread) > 0 && <ReadNotice />}
      {children}
    </Unread>
  );
}
