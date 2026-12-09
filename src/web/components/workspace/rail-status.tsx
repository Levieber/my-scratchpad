import { AppVersion } from "@/web/components/shell/app-version";
import { ThemeSwitcher } from "@/web/components/shell/theme-switcher";
import { useOnline } from "@/web/hooks/online.hook";
import { usePending } from "@/web/hooks/pending.hook";
import { cn } from "@/web/lib/utils";

/** The connection and what is waiting to sync, the app's version, and this device's theme. */
export function RailStatus() {
  const online = useOnline();
  const pending = usePending().length;
  return (
    <>
      <output className="min-w-0">
        <span
          aria-hidden="true"
          className={cn(
            "mr-1.5 inline-block size-1.5 rounded-full align-middle",
            online ? "bg-success" : "bg-destructive",
          )}
        />
        {online ? "online" : "offline"}
        {pending > 0 && ` · ${pending} ${pending === 1 ? "change" : "changes"} to sync`}
      </output>
      <AppVersion />
      <ThemeSwitcher className="ml-auto" />
    </>
  );
}
