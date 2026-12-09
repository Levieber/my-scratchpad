import { useEffect, useState } from "react";

import { AppVersion } from "@/web/components/shell/app-version";
import { ThemeSwitcher } from "@/web/components/shell/theme-switcher";
import { useOnline } from "@/web/hooks/online.hook";
import { usePending } from "@/web/hooks/pending.hook";
import { cn } from "@/web/lib/utils";

// Online saves settle in a moment (and the editor already shows "saving…"): wait before showing
// the rail's sync count while online so routine edits don't flash and shift the footer.
const ONLINE_PENDING_DELAY_MS = 1000;

function useShowPending(online: boolean, hasPending: boolean) {
  // Keep showing once a pending batch has surfaced (offline or slow), so reconnecting doesn't
  // blink the count away while the outbox finishes draining.
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!hasPending) return undefined;
    return () => setShown(false);
  }, [hasPending]);

  useEffect(() => {
    if (!hasPending || shown) return undefined;
    const timer = setTimeout(() => setShown(true), online ? ONLINE_PENDING_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [hasPending, online, shown]);

  return hasPending && (!online || shown);
}

/** The connection and what is waiting to sync, the app's version, and this device's theme. */
export function RailStatus() {
  const online = useOnline();
  const pending = usePending().length;
  const showPending = useShowPending(online, pending > 0);

  return (
    <>
      {showPending && (
        <output className="truncate tabular-nums">
          {pending} {pending === 1 ? "change" : "changes"} to sync
        </output>
      )}
      <div className="flex min-w-0 items-center gap-2">
        <output className="flex flex-none items-center gap-1.5 whitespace-nowrap">
          <span
            aria-hidden="true"
            className={cn(
              "inline-block size-1.5 rounded-full",
              online ? "bg-success" : "bg-destructive",
            )}
          />
          {online ? "online" : "offline"}
        </output>
        <AppVersion />
        <ThemeSwitcher className="ml-auto" />
      </div>
    </>
  );
}
