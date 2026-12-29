import { chosenTimeZone, timeZone } from "@/app/ui/helpers/time-zone";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** `timeZone()`, for what stays on the screen while it is changed. */
export function useTimeZone() {
  useStore(chosenTimeZone);
  return timeZone();
}
