// The time zone this device reads "today" in: its own, or one chosen in Settings. A per-device
// convenience like the theme: storage failing (private mode) means the device's.
import { deviceTimeZone, isTimeZone } from "@/shared/properties";
import { Store } from "@/web/lib/store";

const KEY = "pad-time-zone";

export const storedZone = () => {
  try {
    const zone = localStorage.getItem(KEY);
    return zone && isTimeZone(zone) ? zone : "";
  } catch {
    return "";
  }
};

/** The zone chosen on this device; empty for the device's own. */
export const chosenTimeZone = new Store<string>(storedZone());
chosenTimeZone.subscribe(() => {
  try {
    localStorage.setItem(KEY, chosenTimeZone.get());
  } catch {}
});

/** The zone to send with a request. */
export const timeZone = () => chosenTimeZone.get() || deviceTimeZone();
